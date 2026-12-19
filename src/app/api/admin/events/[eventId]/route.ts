import { requireAdmin } from "@/server/authz";
import { getAdminEvent, updateEvent } from "@/server/events";
import { route, readJson, requireObject, requiredString, parseDate, ApiError } from "@/server/http";

type Context = { params: Promise<{ eventId: string }> };

export async function GET(_request: Request, { params }: Context) {
  return route(async () => {
    await requireAdmin();
    return { event: await getAdminEvent((await params).eventId) };
  });
}

export async function PATCH(request: Request, { params }: Context) {
  return route(async () => {
    const actor = await requireAdmin();
    const body = requireObject(await readJson(request));
    const allowed = ["title", "description", "startsAt", "endsAt"];
    if (Object.keys(body).some((key) => !allowed.includes(key))) {
      throw new ApiError(400, "INVALID_REQUEST", "Event update contains unsupported fields.");
    }
    const patch: {
      title?: string; description?: string; startsAt?: Date; endsAt?: Date;
    } = {};
    if (Object.hasOwn(body, "title")) patch.title = requiredString(body.title, "title", 160);
    if (Object.hasOwn(body, "description")) {
      if (typeof body.description !== "string" || body.description.length > 5000) {
        throw new ApiError(400, "INVALID_REQUEST", "description must be a string of at most 5000 characters.");
      }
      patch.description = body.description.trim();
    }
    if (Object.hasOwn(body, "startsAt")) patch.startsAt = parseDate(body.startsAt, "startsAt");
    if (Object.hasOwn(body, "endsAt")) patch.endsAt = parseDate(body.endsAt, "endsAt");
    if (Object.keys(patch).length === 0) throw new ApiError(400, "INVALID_REQUEST", "At least one event field is required.");
    return { event: await updateEvent((await params).eventId, patch, actor) };
  });
}
