import { requireAdmin } from "@/server/authz";
import { updateSubmission } from "@/server/review";
import { route, readJson, requireObject, requiredString, ApiError } from "@/server/http";

type Context = { params: Promise<{ submissionId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  return route(async () => {
    const actor = await requireAdmin();
    const body = requireObject(await readJson(request));
    const allowed = ["score", "isWinner", "prizeInfo"];
    if (Object.keys(body).length === 0 || Object.keys(body).some((key) => !allowed.includes(key))) {
      throw new ApiError(400, "INVALID_REQUEST", "Provide score, isWinner, or prizeInfo.");
    }
    const patch: { score?: number; isWinner?: boolean; prizeInfo?: string | null } = {};
    if (Object.hasOwn(body, "score")) {
      if (typeof body.score !== "number" || !Number.isFinite(body.score) || body.score < 0) {
        throw new ApiError(400, "INVALID_SCORE", "score must be a non-negative number.");
      }
      patch.score = body.score;
    }
    if (Object.hasOwn(body, "isWinner")) {
      if (typeof body.isWinner !== "boolean") throw new ApiError(400, "INVALID_REQUEST", "isWinner must be boolean.");
      patch.isWinner = body.isWinner;
    }
    if (Object.hasOwn(body, "prizeInfo")) {
      if (body.prizeInfo !== null) patch.prizeInfo = requiredString(body.prizeInfo, "prizeInfo", 2000);
      else patch.prizeInfo = null;
    }
    return { submission: await updateSubmission((await params).submissionId, patch, actor) };
  });
}
