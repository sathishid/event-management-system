import { requireAdmin } from "@/server/authz";
import { createEvent, listAdminEvents } from "@/server/events";
import { route, readJson, requireObject, requiredString, parseDate } from "@/server/http";

export async function GET() {
  return route(async () => {
    await requireAdmin();
    return { events: await listAdminEvents() };
  });
}

export async function POST(request: Request) {
  return route(async () => {
    const actor = await requireAdmin();
    const body = requireObject(await readJson(request));
    const event = await createEvent({
      title: requiredString(body.title, "title", 160),
      description: typeof body.description === "string" ? body.description.trim().slice(0, 5000) : "",
      startsAt: parseDate(body.startsAt, "startsAt"),
      endsAt: parseDate(body.endsAt, "endsAt"),
      actor,
    });
    return { event };
  });
}
