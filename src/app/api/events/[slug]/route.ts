import { findPublicEvent } from "@/server/events";
import { route } from "@/server/http";

type Context = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, { params }: Context) {
  return route(async () => ({ event: await findPublicEvent((await params).slug) }));
}
