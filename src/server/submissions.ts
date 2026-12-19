import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { transaction, query } from "@/server/db";
import { getRuntimeConfig } from "@/server/env";
import { ApiError } from "@/server/http";
import {
  assertAccountSubmissionAllowed,
  assertRequiredMediaSelection,
  assertSubmissionCapacity,
  buildSubmissionObjectKey,
  submissionStatusForAssets,
  type MediaKind,
} from "@/server/policy";
import {
  abortMultipartUpload,
  completeMultipartUpload,
  createMultipartUpload,
  deleteSubmissionObject,
} from "@/server/storage";
import { enforceIpUploadLimit, hashIdentifier } from "@/server/rate-limit";

type SubmissionRecord = {
  id: string;
  group_id: string;
  event_id: string;
  upload_token_hash: string;
  status: "initiated" | "partial" | "uploaded" | "failed";
};

const accountSubmissionIndex = "submissions_event_account_active_idx";

function mapAccountSubmissionError(error: unknown): never {
  const databaseError = error && typeof error === "object"
    ? error as { code?: string; column?: string; constraint?: string; message?: string }
    : {};
  if (databaseError.code === "42703" &&
      (databaseError.column === "account_user_id" || databaseError.message?.includes("account_user_id"))) {
    throw new ApiError(
      503,
      "SUBMISSION_ACCOUNT_SCHEMA_REQUIRED",
      "Apply database migration 002_account_submissions.sql before accepting submissions.",
    );
  }
  if (databaseError.code === "23505" && databaseError.constraint === accountSubmissionIndex) {
    throw new ApiError(
      409,
      "ACCOUNT_ALREADY_SUBMITTED",
      "This account already has a submission for this event.",
    );
  }
  throw error;
}

export type SubmissionMediaRecord = {
  id: string;
  kind: MediaKind;
  content_type: string;
  size_bytes: string;
  duration_seconds: number | null;
  object_key: string;
  upload_id: string;
  status: "initiated" | "uploaded" | "failed";
};

type SupersededMediaRecord = {
  id: string;
  submission_id: string;
  object_key: string;
  upload_id: string;
  status: SubmissionMediaRecord["status"];
};

export type MediaUploadInput = {
  kind: MediaKind;
  contentType: string;
  sizeBytes: number;
  durationSeconds?: number;
};

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function assertToken(storedHash: string, token: string): void {
  const expected = Buffer.from(storedHash, "hex");
  const actual = Buffer.from(tokenHash(token), "hex");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new ApiError(403, "INVALID_UPLOAD_TOKEN", "Upload authorization is invalid.");
  }
}

async function cleanupSupersededSubmissionMedia(assets: SupersededMediaRecord[]): Promise<void> {
  const cleanupResults = await Promise.allSettled(assets.map((asset) => {
    if (asset.status === "uploaded") return deleteSubmissionObject(asset.object_key);
    if (asset.upload_id !== "pending") {
      return abortMultipartUpload({ objectKey: asset.object_key, uploadId: asset.upload_id });
    }
    return Promise.resolve();
  }));
  cleanupResults.forEach((result, index) => {
    if (result.status === "rejected") {
      const asset = assets[index];
      console.error(
        asset.status === "uploaded"
          ? "Unable to delete superseded uploaded submission media"
          : "Unable to abort superseded incomplete multipart upload",
        { submissionId: asset.submission_id, assetId: asset.id, error: result.reason },
      );
    }
  });
}

export async function createSubmission(input: {
  slug: string;
  name: string;
  place: string;
  media: MediaUploadInput[];
  deviceId: string;
  ipHash: string;
  accountUserId?: string | null;
}) {
  const config = getRuntimeConfig();
  await enforceIpUploadLimit(input.ipHash);
  assertRequiredMediaSelection(input.media.map(({ kind }) => kind));
  const id = crypto.randomUUID();
  const token = randomBytes(32).toString("base64url");
  let prepared: {
    id: string;
    assets: Array<{ assetId: string; kind: MediaKind; objectKey: string; contentType: string }>;
    supersededMedia: SupersededMediaRecord[];
  };
  try {
    prepared = await transaction(async (client) => {
      const events = await client.query<{ id: string; group_id: string; ends_at: Date }>(
        `SELECT id, group_id, ends_at FROM events WHERE slug = $1 FOR UPDATE`,
        [input.slug],
      );
      const event = events.rows[0];
      if (!event) throw new ApiError(404, "EVENT_NOT_FOUND", "Event was not found.");
      if (new Date(event.ends_at).getTime() <= Date.now()) {
        throw new ApiError(410, "EVENT_CLOSED", "This event is no longer accepting submissions.");
      }

      let supersededMedia: SupersededMediaRecord[] = [];
      if (input.accountUserId) {
        const existing = await client.query<{ id: string; status: SubmissionRecord["status"] }>(
          `SELECT id, status FROM submissions
           WHERE event_id = $1 AND account_user_id = $2 AND status <> 'failed'
           ORDER BY created_at, id
           FOR UPDATE`,
          [event.id, input.accountUserId],
        );
        const completed = existing.rows.find((submission) => submission.status === "uploaded");
        assertAccountSubmissionAllowed(completed?.status ?? null);
        const incompleteIds = existing.rows
          .filter((submission) => submission.status === "initiated" || submission.status === "partial")
          .map((submission) => submission.id);
        if (incompleteIds.length > 0) {
          const media = await client.query<SupersededMediaRecord>(
            `SELECT id, submission_id, object_key, upload_id, status
             FROM submission_media
             WHERE submission_id = ANY($1::uuid[])
             ORDER BY submission_id, id
             FOR UPDATE`,
            [incompleteIds],
          );
          supersededMedia = media.rows;
          await client.query(
            `UPDATE submission_media SET status = 'failed'
             WHERE submission_id = ANY($1::uuid[])`,
            [incompleteIds],
          );
          await client.query(
            `UPDATE submissions SET status = 'failed', updated_at = now()
             WHERE id = ANY($1::uuid[])`,
            [incompleteIds],
          );
        }
      }

      const countResult = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM submissions
         WHERE event_id = $1 AND status <> 'failed'`,
        [event.id],
      );
      const deviceHash = hashIdentifier(input.deviceId);
      const deviceCount = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM submissions
         WHERE event_id = $1 AND device_id_hash = $2 AND status <> 'failed'`,
        [event.id, deviceHash],
      );
      assertSubmissionCapacity(
        Number(countResult.rows[0].count),
        Number(deviceCount.rows[0].count),
        config.MAX_SUBMISSIONS_PER_EVENT,
        config.MAX_SUBMISSIONS_PER_DEVICE_PER_EVENT,
      );

      await client.query(
        `INSERT INTO submissions
         (id, group_id, event_id, participant_name, place, device_id_hash, ip_hash, upload_token_hash, account_user_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          id, event.group_id, event.id, input.name, input.place, deviceHash, input.ipHash,
          tokenHash(token), input.accountUserId ?? null,
        ],
      );

      const assets: Array<{ assetId: string; kind: MediaKind; objectKey: string; contentType: string }> = [];
      for (const media of input.media) {
        const assetId = crypto.randomUUID();
        const objectKey = buildSubmissionObjectKey(event.group_id, event.id, id, media.kind);
        await client.query(
          `INSERT INTO submission_media
           (id, submission_id, kind, content_type, size_bytes, duration_seconds, object_key, upload_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'pending')`,
          [assetId, id, media.kind, media.contentType, media.sizeBytes, media.durationSeconds ?? null, objectKey],
        );
        assets.push({ assetId, kind: media.kind, objectKey, contentType: media.contentType });
      }
      return { id, assets, supersededMedia };
    });
  } catch (error) {
    mapAccountSubmissionError(error);
  }

  await cleanupSupersededSubmissionMedia(prepared.supersededMedia);

  const uploads: Array<{ assetId: string; kind: MediaKind; objectKey: string; uploadId: string }> = [];
  try {
    for (const asset of prepared.assets) {
      const uploadId = await createMultipartUpload({
        objectKey: asset.objectKey,
        contentType: asset.contentType,
      });
      uploads.push({ assetId: asset.assetId, kind: asset.kind, objectKey: asset.objectKey, uploadId });
      const updated = await query<{ id: string }>(
        `UPDATE submission_media SET upload_id = $2 WHERE id = $1 AND status = 'initiated' RETURNING id`,
        [asset.assetId, uploadId],
      );
      if (!updated.length) {
        throw new ApiError(409, "UPLOAD_SUPERSEDED", "This upload was replaced by a newer submission.");
      }
    }
  } catch (error) {
    const abortResults = await Promise.allSettled(uploads.map((upload) =>
      abortMultipartUpload({ objectKey: upload.objectKey, uploadId: upload.uploadId }),
    ));
    for (const result of abortResults) {
      if (result.status === "rejected") console.error("Unable to abort failed submission upload", result.reason);
    }
    try {
      await transaction(async (client) => {
        await client.query(`UPDATE submissions SET status = 'failed' WHERE id = $1`, [prepared.id]);
        await client.query(`UPDATE submission_media SET status = 'failed' WHERE submission_id = $1`, [prepared.id]);
      });
    } catch (cleanupError) {
      console.error("Unable to mark failed submission upload", { submissionId: prepared.id, cleanupError });
    }
    throw error;
  }

  return {
    submissionId: prepared.id,
    uploadToken: token,
    assets: uploads.map((upload) => ({
      ...upload,
      partSizeBytes: config.UPLOAD_PART_SIZE_BYTES,
    })),
  };
}

export async function getEventSubmissionStatus(
  slug: string,
  accountUserId: string | null,
): Promise<{ signedIn: boolean; submitted: boolean }> {
  try {
    const events = await query<{ id: string }>(`SELECT id FROM events WHERE slug = $1`, [slug]);
    const event = events[0];
    if (!event) throw new ApiError(404, "EVENT_NOT_FOUND", "Event was not found.");
    if (!accountUserId) return { signedIn: false, submitted: false };

    const submissions = await query<{ has_submission: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM submissions
         WHERE event_id = $1 AND account_user_id = $2 AND status = 'uploaded'
       ) AS has_submission`,
      [event.id, accountUserId],
    );
    return { signedIn: true, submitted: submissions[0]?.has_submission ?? false };
  } catch (error) {
    mapAccountSubmissionError(error);
  }
}

export async function getSubmissionAssetForUpload(
  id: string,
  assetId: string,
  token: string,
): Promise<SubmissionRecord & Omit<SubmissionMediaRecord, "id"> & {
  submission_status: SubmissionRecord["status"];
  assetId: string;
}> {
  const submissions = await query<SubmissionRecord>(
    `SELECT id, group_id, event_id, upload_token_hash, status
     FROM submissions WHERE id = $1`,
    [id],
  );
  const submission = submissions[0];
  if (!submission || submission.status === "failed") {
    throw new ApiError(404, "SUBMISSION_NOT_FOUND", "Submission was not found.");
  }
  assertToken(submission.upload_token_hash, token);

  const mediaRows = await query<SubmissionMediaRecord>(
    `SELECT id, kind, content_type, size_bytes, duration_seconds, object_key, upload_id, status
     FROM submission_media WHERE submission_id = $1 AND id = $2`,
    [id, assetId],
  );
  const media = mediaRows[0];
  if (!media) {
    throw new ApiError(404, "SUBMISSION_MEDIA_NOT_FOUND", "Submission media was not found.");
  }
  if (media.status === "failed") throw new ApiError(404, "SUBMISSION_MEDIA_NOT_FOUND", "Submission media was not found.");
  return {
    ...submission,
    kind: media.kind,
    content_type: media.content_type,
    size_bytes: media.size_bytes,
    duration_seconds: media.duration_seconds,
    object_key: media.object_key,
    upload_id: media.upload_id,
    status: media.status,
    submission_status: submission.status,
    assetId: media.id,
  };
}

export async function assertSubmissionEventOpen(eventId: string): Promise<void> {
  const rows = await query<{ ends_at: Date }>(
    `SELECT ends_at FROM events WHERE id = $1`,
    [eventId],
  );
  if (!rows[0]) throw new ApiError(404, "EVENT_NOT_FOUND", "Event was not found.");
  if (new Date(rows[0].ends_at).getTime() <= Date.now()) {
    throw new ApiError(410, "EVENT_CLOSED", "This event is no longer accepting submissions.");
  }
}

export async function completeSubmission(
  id: string,
  token: string,
  assets: { assetId: string; parts: { PartNumber: number; ETag: string }[] }[],
): Promise<"uploaded"> {
  const submissionRows = await query<SubmissionRecord>(
    `SELECT id, group_id, event_id, upload_token_hash, status FROM submissions WHERE id = $1`,
    [id],
  );
  const submission = submissionRows[0];
  if (!submission || submission.status === "failed") {
    throw new ApiError(404, "SUBMISSION_NOT_FOUND", "Submission was not found.");
  }
  assertToken(submission.upload_token_hash, token);

  const allAssets = await query<SubmissionMediaRecord>(
    `SELECT id, kind, content_type, size_bytes, duration_seconds, object_key, upload_id, status
     FROM submission_media WHERE submission_id = $1 ORDER BY kind`,
    [id],
  );
  if (assets.length !== allAssets.length ||
      new Set(assets.map((asset) => asset.assetId)).size !== assets.length ||
      assets.some((asset) => !allAssets.some((existing) => existing.id === asset.assetId))) {
    throw new ApiError(400, "INVALID_ASSETS", "Completion must include every selected media asset exactly once.");
  }

  for (const submitted of assets) {
    try {
      await transaction(async (client) => {
        const event = await client.query<{ ends_at: Date }>(
          `SELECT ends_at FROM events WHERE id = $1 FOR UPDATE`,
          [submission.event_id],
        );
        if (!event.rows[0] || new Date(event.rows[0].ends_at).getTime() <= Date.now()) {
          throw new ApiError(410, "EVENT_CLOSED", "This event is no longer accepting submissions.");
        }
        const parentResult = await client.query<SubmissionRecord>(
          `SELECT id, group_id, event_id, upload_token_hash, status
           FROM submissions WHERE id = $1 FOR UPDATE`,
          [id],
        );
        const parent = parentResult.rows[0];
        if (!parent || parent.status === "failed") {
          throw new ApiError(404, "SUBMISSION_NOT_FOUND", "Submission was not found.");
        }
        assertToken(parent.upload_token_hash, token);
        const mediaResult = await client.query<SubmissionMediaRecord>(
          `SELECT id, kind, content_type, size_bytes, duration_seconds, object_key, upload_id, status
           FROM submission_media WHERE submission_id = $1 AND id = $2 FOR UPDATE`,
          [id, submitted.assetId],
        );
        const media = mediaResult.rows[0];
        if (!media || media.status === "failed") {
          throw new ApiError(404, "SUBMISSION_MEDIA_NOT_FOUND", "Submission media was not found.");
        }
        if (media.status === "uploaded") return;
        const expectedParts = Math.ceil(Number(media.size_bytes) / getRuntimeConfig().UPLOAD_PART_SIZE_BYTES);
        if (submitted.parts.length !== expectedParts ||
            submitted.parts.some((part, index) => part.PartNumber !== index + 1)) {
          throw new ApiError(400, "INCOMPLETE_UPLOAD", "All parts for each selected media asset are required.");
        }
        await completeMultipartUpload({
          objectKey: media.object_key,
          uploadId: media.upload_id,
          parts: submitted.parts,
          expectedSizeBytes: Number(media.size_bytes),
          expectedContentType: media.content_type,
        });
        await client.query(
          `UPDATE submission_media SET status = 'uploaded', uploaded_at = now(),
             expires_at = now() + interval '90 days' WHERE id = $1`,
          [media.id],
        );
        const assetStatuses = await client.query<{ status: "initiated" | "uploaded" | "failed" }>(
          `SELECT status FROM submission_media WHERE submission_id = $1`,
          [id],
        );
        const status = submissionStatusForAssets(assetStatuses.rows.map((asset) => asset.status));
        await client.query(
          `UPDATE submissions SET status = $2, updated_at = now() WHERE id = $1`,
          [id, status],
        );
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === "UPLOADED_OBJECT_MISMATCH") {
        const cleanupResults = await Promise.allSettled(
          allAssets.map((asset) => deleteSubmissionObject(asset.object_key)),
        );
        for (const result of cleanupResults) {
          if (result.status === "rejected") {
            console.error("Unable to remove invalid submission media", { submissionId: id, error: result.reason });
          }
        }
        try {
          await transaction(async (client) => {
            await client.query(
              `UPDATE submission_media SET status = 'failed' WHERE submission_id = $1`,
              [id],
            );
            await client.query(
              `UPDATE submissions SET status = 'failed', updated_at = now() WHERE id = $1`,
              [id],
            );
          });
        } catch (cleanupError) {
          console.error("Unable to mark invalid media submission as failed", { submissionId: id, cleanupError });
        }
      }
      throw error;
    }
  }

  const finalStatus = await query<{ status: SubmissionRecord["status"] }>(
    `SELECT status FROM submissions WHERE id = $1`,
    [id],
  );
  if (finalStatus[0]?.status !== "uploaded") {
    throw new ApiError(409, "UPLOAD_INCOMPLETE", "The selected media asset must be fully uploaded.");
  }
  return "uploaded";
}
