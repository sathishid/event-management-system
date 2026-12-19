import { query, transaction } from "@/server/db";
import { ApiError } from "@/server/http";
import type { AuthUser } from "@/server/authz";

export async function listEventSubmissions(eventId: string) {
  const rows = await query<{
    id: string; participant_name: string; place: string;
    assets: Array<{ assetId: string; kind: string; contentType: string; sizeBytes: number; durationSeconds: number | null; status: string }>;
    status: string; score: string | null;
    is_winner: boolean; prize_info: string | null; created_at: Date;
  }>(
    `SELECT s.id, s.participant_name, s.place, s.status, s.score, s.is_winner, s.prize_info, s.created_at,
       COALESCE(
         json_agg(json_build_object(
           'assetId', m.id,
           'kind', m.kind,
           'contentType', m.content_type,
           'sizeBytes', m.size_bytes,
           'durationSeconds', m.duration_seconds,
           'status', m.status
         ) ORDER BY CASE m.kind WHEN 'audio' THEN 0 ELSE 1 END)
         FILTER (WHERE m.id IS NOT NULL),
         '[]'::json
       ) AS assets
     FROM submissions s
     LEFT JOIN submission_media m ON m.submission_id = s.id
     WHERE s.event_id = $1 AND s.status = 'uploaded'
     GROUP BY s.id
     ORDER BY s.score DESC NULLS LAST, s.created_at ASC`,
    [eventId],
  );
  return rows.map((row, index) => ({
    id: row.id,
    name: row.participant_name,
    place: row.place,
    assets: row.assets.map((asset) => ({
      ...asset,
      sizeBytes: Number(asset.sizeBytes),
    })),
    status: row.status,
    score: row.score === null ? null : Number(row.score),
    rank: index + 1,
    isWinner: row.is_winner,
    prizeInfo: row.prize_info,
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

export async function listEventVideos(slug: string) {
  const rows = await query<{
    id: string; participant_name: string; place: string;
    assets: Array<{ assetId: string; kind: string; contentType: string; sizeBytes: number; durationSeconds: number | null; status: string }>;
    created_at: Date;
  }>(
    `SELECT s.id, s.participant_name, s.place, s.created_at,
       json_agg(json_build_object(
         'assetId', m.id,
         'kind', m.kind,
         'contentType', m.content_type,
         'sizeBytes', m.size_bytes,
         'durationSeconds', m.duration_seconds,
         'status', m.status
       ) ORDER BY CASE m.kind WHEN 'audio' THEN 0 ELSE 1 END) AS assets
     FROM submissions s
     JOIN events e ON e.id = s.event_id
     JOIN submission_media m ON m.submission_id = s.id AND m.status = 'uploaded'
     WHERE e.slug = $1
       AND EXISTS (
         SELECT 1 FROM submission_media video
         WHERE video.submission_id = s.id AND video.kind = 'video' AND video.status = 'uploaded'
       )
     GROUP BY s.id
     ORDER BY s.created_at`,
    [slug],
  );
  return {
    videos: rows.map((row) => ({
      submissionId: row.id, name: row.participant_name, place: row.place,
      assets: row.assets.map((asset) => ({
        ...asset,
        sizeBytes: Number(asset.sizeBytes),
      })),
      createdAt: new Date(row.created_at).toISOString(),
    })),
  };
}

export async function updateSubmission(id: string, patch: {
  score?: number; isWinner?: boolean; prizeInfo?: string | null;
}, actor: AuthUser) {
  return transaction(async (client) => {
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM submissions WHERE id = $1 AND status = 'uploaded' FOR UPDATE`,
      [id],
    );
    if (!existing.rows[0]) throw new ApiError(404, "SUBMISSION_NOT_FOUND", "Submission was not found.");
    const rows = await client.query(
      `UPDATE submissions SET score = COALESCE($2, score), is_winner = COALESCE($3, is_winner),
       prize_info = CASE WHEN $4::boolean THEN $5 ELSE prize_info END
       WHERE id = $1 RETURNING id, score, is_winner, prize_info`,
      [id, patch.score ?? null, patch.isWinner ?? null, Object.hasOwn(patch, "prizeInfo"), patch.prizeInfo ?? null],
    );
    await client.query(
      `INSERT INTO audit_events (actor_id, action, subject_type, subject_id, details)
       VALUES ($1,'submission.reviewed','submission',$2,$3::jsonb)`,
      [actor.id, id, JSON.stringify(patch)],
    );
    return rows.rows[0];
  });
}
