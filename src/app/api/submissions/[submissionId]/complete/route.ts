import { route, readJson, requireObject, requiredString, ApiError } from "@/server/http";
import { completeSubmission } from "@/server/submissions";

type Context = { params: Promise<{ submissionId: string }> };
type CompletedAsset = {
  assetId: string;
  parts: { PartNumber: number; ETag: string }[];
};

export async function POST(request: Request, { params }: Context) {
  return route(async () => {
    const body = requireObject(await readJson(request));
    if (!Array.isArray(body.assets) || body.assets.length < 1 || body.assets.length > 2) {
      throw new ApiError(400, "INVALID_ASSETS", "Completion must include audio and any selected video asset.");
    }
    const assets: CompletedAsset[] = body.assets.map((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new ApiError(400, "INVALID_ASSETS", "Each asset must include its identifier and multipart parts.");
      }
      const asset = value as Record<string, unknown>;
      const assetId = requiredString(asset.assetId, "assetId", 64);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(assetId)) {
        throw new ApiError(400, "INVALID_ASSETS", "assetId must be a UUID.");
      }
      if (!Array.isArray(asset.parts) || asset.parts.length > 10_000) {
        throw new ApiError(400, "INVALID_PARTS", "Each asset must include its uploaded multipart parts.");
      }
      const parts = asset.parts.map((value) => {
        if (!value || typeof value !== "object" || Array.isArray(value)) {
          throw new ApiError(400, "INVALID_PARTS", "Each part must include a part number and ETag.");
        }
        const part = value as Record<string, unknown>;
        if (!Number.isInteger(part.partNumber) || (part.partNumber as number) < 1 ||
            typeof part.etag !== "string" || !/^"?[A-Za-z0-9+/_=-]{1,200}"?$/.test(part.etag)) {
          throw new ApiError(400, "INVALID_PARTS", "Each part must include a valid part number and ETag.");
        }
        return { PartNumber: part.partNumber as number, ETag: part.etag };
      }).sort((a, b) => a.PartNumber - b.PartNumber);
      if (parts.some((part, index) => index > 0 && parts[index - 1].PartNumber === part.PartNumber)) {
        throw new ApiError(400, "INVALID_PARTS", "Multipart part numbers must be unique.");
      }
      return { assetId, parts };
    });
    if (new Set(assets.map((asset) => asset.assetId)).size !== assets.length) {
      throw new ApiError(400, "INVALID_ASSETS", "Each selected asset must be included exactly once.");
    }
    const { submissionId } = await params;
    await completeSubmission(
      submissionId,
      requiredString(body.uploadToken, "uploadToken", 200),
      assets,
    );
    return { submissionId, status: "uploaded" as const };
  });
}
