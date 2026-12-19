import { requireAdmin } from "@/server/authz";
import { listEventSubmissions } from "@/server/review";
import { route } from "@/server/http";

type Context = { params: Promise<{ eventId: string }> };

export async function GET(_request: Request, { params }: Context) {
  return route(async () => {
    await requireAdmin();
    return { submissions: await listEventSubmissions((await params).eventId) };
  });
}
