import { requireAdmin, requireUser } from "@/server/authz";
import { query } from "@/server/db";
import { ApiError, route } from "@/server/http";
import { signPlaybackUrl } from "@/server/storage";

type Context = { params: Promise<{ submissionId: string; assetId: string }> };

export async function GET(_request: Request, { params }: Context) {
  return route(async () => {
    try {
      await requireAdmin();
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 403) throw error;
      await requireUser();
    }
    const { submissionId, assetId } = await params;
    const rows = await query<{ object_key: string }>(
      `SELECT object_key FROM submission_media
       WHERE submission_id = $1 AND id = $2 AND status = 'uploaded' AND expires_at > now()`,
      [submissionId, assetId],
    );
    if (!rows[0]) {
      throw new ApiError(404, "SUBMISSION_MEDIA_NOT_FOUND", "Uploaded media was not found.");
    }
    return signPlaybackUrl(rows[0].object_key);
  });
}
