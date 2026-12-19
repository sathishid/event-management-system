import { getOptionalUser } from "@/server/authz";
import { route } from "@/server/http";
import { getEventSubmissionStatus } from "@/server/submissions";

type Context = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, { params }: Context) {
  return route(async () => {
    const user = await getOptionalUser();
    return getEventSubmissionStatus((await params).slug, user?.id ?? null);
  });
}
