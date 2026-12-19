import { requireUser } from "@/server/authz";
import { route } from "@/server/http";
import { listEventVideos } from "@/server/review";

type Context = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, { params }: Context) {
  return route(async () => {
    await requireUser();
    return listEventVideos((await params).slug);
  });
}
