import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  query: vi.fn(),
  clientQuery: vi.fn(),
  completeMultipartUpload: vi.fn(),
  createMultipartUpload: vi.fn(),
  abortMultipartUpload: vi.fn(),
  deleteSubmissionObject: vi.fn(),
}));

vi.mock("@/server/db", () => ({
  transaction: mocks.transaction,
  query: mocks.query,
}));

vi.mock("@/server/env", () => ({
  getRuntimeConfig: () => ({
    MAX_SUBMISSIONS_PER_EVENT: 100,
    MAX_SUBMISSIONS_PER_DEVICE_PER_EVENT: 2,
    UPLOAD_PART_SIZE_BYTES: 8 * 1024 * 1024,
  }),
}));

vi.mock("@/server/rate-limit", () => ({
  enforceIpUploadLimit: vi.fn(),
  hashIdentifier: () => "device-hash",
}));

vi.mock("@/server/storage", () => ({
  abortMultipartUpload: mocks.abortMultipartUpload,
  completeMultipartUpload: mocks.completeMultipartUpload,
  createMultipartUpload: mocks.createMultipartUpload,
  deleteSubmissionObject: mocks.deleteSubmissionObject,
}));

import { completeSubmission, createSubmission } from "./submissions";

const event = {
  id: "d4507e57-65dc-471d-8be3-3cef6bd0df14",
  group_id: "b46c6e7c-8154-46da-a344-82f6c0486a14",
  ends_at: new Date("2099-01-01T00:00:00.000Z"),
};

function setupDatabase(existingStatus: "initiated" | "partial" | "uploaded" | "failed") {
  const statements: string[] = [];
  mocks.clientQuery.mockImplementation(async (text: string) => {
    statements.push(text.replace(/\s+/g, " ").trim());
    if (text.includes("FROM events WHERE slug")) return { rows: [event] };
    if (text.includes("SELECT id, status FROM submissions")) {
      return {
        rows: existingStatus === "failed"
          ? []
          : [{ id: "20c9b7a3-e027-4e31-b803-820e73df2701", status: existingStatus }],
      };
    }
    if (text.includes("FROM submission_media") && text.includes("FOR UPDATE")) {
      return {
        rows: [{
          id: "2f6d4bb6-3a4b-4ff8-9600-6803d5ec0a10",
          submission_id: "20c9b7a3-e027-4e31-b803-820e73df2701",
          object_key: "submissions/old/audio",
          upload_id: "old-upload-id",
          status: "initiated",
        }],
      };
    }
    if (text.includes("count(*)::text")) return { rows: [{ count: "1" }] };
    return { rows: [] };
  });
  mocks.transaction.mockImplementation(async (work: (client: unknown) => Promise<unknown>) =>
    work({ query: mocks.clientQuery }),
  );
  return statements;
}

describe("account submission replacement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.query.mockImplementation(async (text: string) =>
      text.includes("UPDATE submission_media SET upload_id") ? [{ id: "new-asset" }] : [],
    );
    mocks.createMultipartUpload.mockResolvedValue("new-upload-id");
    mocks.completeMultipartUpload.mockResolvedValue(undefined);
    mocks.abortMultipartUpload.mockResolvedValue(undefined);
    mocks.deleteSubmissionObject.mockResolvedValue(undefined);
  });

  it("fails an incomplete prior record and aborts its multipart upload before creating a replacement", async () => {
    const statements = setupDatabase("partial");
    const result = await createSubmission({
      slug: "event",
      name: "Participant",
      place: "Town",
      media: [{ kind: "audio", contentType: "audio/webm", sizeBytes: 1024 }],
      deviceId: "device-identifier",
      ipHash: "ip-hash",
      accountUserId: "a1c85eb0-6c8c-4c64-9f4f-1ba12a414270",
    });

    expect(result.assets).toHaveLength(1);
    expect(mocks.abortMultipartUpload).toHaveBeenCalledWith({
      objectKey: "submissions/old/audio",
      uploadId: "old-upload-id",
    });
    expect(statements.some((sql) => sql.includes("UPDATE submissions SET status = 'failed'"))).toBe(true);
    expect(statements.some((sql) => sql.includes("UPDATE submission_media SET status = 'failed'"))).toBe(true);
  });

  it("keeps a completed account submission and reports an explicit conflict", async () => {
    setupDatabase("uploaded");

    await expect(createSubmission({
      slug: "event",
      name: "Participant",
      place: "Town",
      media: [{ kind: "video", contentType: "video/webm", sizeBytes: 1024, durationSeconds: 30 }],
      deviceId: "device-identifier",
      ipHash: "ip-hash",
      accountUserId: "a1c85eb0-6c8c-4c64-9f4f-1ba12a414270",
    })).rejects.toMatchObject({
      status: 409,
      code: "ACCOUNT_ALREADY_SUBMITTED",
    });
    expect(mocks.createMultipartUpload).not.toHaveBeenCalled();
    expect(mocks.abortMultipartUpload).not.toHaveBeenCalled();
  });

  it("logs multipart cleanup failures without preventing the replacement", async () => {
    setupDatabase("initiated");
    mocks.abortMultipartUpload.mockRejectedValue(new Error("storage cleanup failed"));
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(createSubmission({
      slug: "event",
      name: "Participant",
      place: "Town",
      media: [{ kind: "audio", contentType: "audio/webm", sizeBytes: 1024 }],
      deviceId: "device-identifier",
      ipHash: "ip-hash",
      accountUserId: "a1c85eb0-6c8c-4c64-9f4f-1ba12a414270",
    })).resolves.toMatchObject({ assets: [{ uploadId: "new-upload-id" }] });
    expect(errorLog).toHaveBeenCalledWith(
      "Unable to abort superseded incomplete multipart upload",
      expect.objectContaining({ assetId: "2f6d4bb6-3a4b-4ff8-9600-6803d5ec0a10" }),
    );
    errorLog.mockRestore();
  });

  it("aborts an upload if a concurrent initiation supersedes it during storage setup", async () => {
    setupDatabase("failed");
    mocks.query.mockResolvedValue([]);
    await expect(createSubmission({
      slug: "event",
      name: "Participant",
      place: "Town",
      media: [{ kind: "audio", contentType: "audio/webm", sizeBytes: 1024 }],
      deviceId: "device-identifier",
      ipHash: "ip-hash",
      accountUserId: "a1c85eb0-6c8c-4c64-9f4f-1ba12a414270",
    })).rejects.toMatchObject({ status: 409, code: "UPLOAD_SUPERSEDED" });
    expect(mocks.abortMultipartUpload).toHaveBeenCalledWith(
      expect.objectContaining({ uploadId: "new-upload-id" }),
    );
  });

  it("serializes completion under the event lock and keeps upload-token completion retries working", async () => {
    const submissionId = "20c9b7a3-e027-4e31-b803-820e73df2701";
    const assetId = "2f6d4bb6-3a4b-4ff8-9600-6803d5ec0a10";
    const token = "existing-upload-token";
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const lockStatements: string[] = [];
    mocks.query
      .mockResolvedValueOnce([{
        id: submissionId,
        group_id: event.group_id,
        event_id: event.id,
        upload_token_hash: tokenHash,
        status: "initiated",
      }])
      .mockResolvedValueOnce([{
        id: assetId,
        kind: "audio",
        content_type: "audio/webm",
        size_bytes: "1024",
        duration_seconds: null,
        object_key: "submissions/current/audio",
        upload_id: "current-upload-id",
        status: "initiated",
      }])
      .mockResolvedValueOnce([{ status: "uploaded" }]);
    mocks.clientQuery.mockImplementation(async (text: string) => {
      lockStatements.push(text.replace(/\s+/g, " ").trim());
      if (text.includes("FROM events")) return { rows: [{ ends_at: event.ends_at }] };
      if (text.includes("FROM submissions") && text.includes("FOR UPDATE")) {
        return {
          rows: [{
            id: submissionId,
            group_id: event.group_id,
            event_id: event.id,
            upload_token_hash: tokenHash,
            status: "initiated",
          }],
        };
      }
      if (text.includes("FROM submission_media") && text.includes("FOR UPDATE")) {
        return {
          rows: [{
            id: assetId,
            kind: "audio",
            content_type: "audio/webm",
            size_bytes: "1024",
            duration_seconds: null,
            object_key: "submissions/current/audio",
            upload_id: "current-upload-id",
            status: "initiated",
          }],
        };
      }
      if (text.includes("SELECT status FROM submission_media")) {
        return { rows: [{ status: "uploaded" }] };
      }
      return { rows: [] };
    });
    mocks.transaction.mockImplementation(async (work: (client: unknown) => Promise<unknown>) =>
      work({ query: mocks.clientQuery }),
    );

    await expect(completeSubmission(submissionId, token, [{
      assetId,
      parts: [{ PartNumber: 1, ETag: "part-etag" }],
    }])).resolves.toBe("uploaded");

    const eventLockIndex = lockStatements.findIndex((sql) => sql.includes("FROM events") && sql.includes("FOR UPDATE"));
    const submissionLockIndex = lockStatements.findIndex((sql) =>
      sql.includes("FROM submissions") && sql.includes("FOR UPDATE"));
    expect(eventLockIndex).toBeGreaterThanOrEqual(0);
    expect(submissionLockIndex).toBeGreaterThan(eventLockIndex);
    expect(mocks.completeMultipartUpload).toHaveBeenCalledOnce();
  });

  it("rejects completion using a token from a superseded submission", async () => {
    const submissionId = "20c9b7a3-e027-4e31-b803-820e73df2701";
    const token = "old-upload-token";
    mocks.query.mockResolvedValueOnce([{
      id: submissionId,
      group_id: event.group_id,
      event_id: event.id,
      upload_token_hash: createHash("sha256").update(token).digest("hex"),
      status: "failed",
    }]);

    await expect(completeSubmission(submissionId, token, [{
      assetId: "2f6d4bb6-3a4b-4ff8-9600-6803d5ec0a10",
      parts: [{ PartNumber: 1, ETag: "part-etag" }],
    }])).rejects.toMatchObject({ status: 404, code: "SUBMISSION_NOT_FOUND" });
    expect(mocks.completeMultipartUpload).not.toHaveBeenCalled();
  });
});
