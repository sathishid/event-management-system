import { requireAdmin } from "@/server/authz";
import { getAdminEvent, updateEvent } from "@/server/events";
import { route, readJson, requireObject, ApiError } from "@/server/http";
import { signPosterUpload } from "@/server/storage";

type Context = { params: Promise<{ eventId: string }> };

export async function POST(request: Request, { params }: Context) {
  return route(async () => {
    const actor = await requireAdmin();
    const { eventId } = await params;
    await getAdminEvent(eventId);
    const body = requireObject(await readJson(request));
    const contentType = body.contentType;
    if (contentType !== "image/jpeg" && contentType !== "image/png" && contentType !== "image/webp") {
      throw new ApiError(400, "UNSUPPORTED_MEDIA_TYPE", "Poster must be JPEG, PNG, or WebP.");
    }
    const upload = await signPosterUpload(eventId, contentType);
    await updateEvent(eventId, { posterKey: upload.key }, actor);
    return { uploadUrl: upload.url, posterUrl: upload.publicUrl, expiresAt: upload.expiresAt };
  });
}
