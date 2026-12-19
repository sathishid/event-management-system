import { getRuntimeConfig } from "@/server/env";
import { route, readJson, requireObject, requiredString, ApiError } from "@/server/http";
import { assertPartNumber } from "@/server/policy";
import { assertSubmissionEventOpen, getSubmissionAssetForUpload } from "@/server/submissions";
import { signUploadPart } from "@/server/storage";

type Context = { params: Promise<{ submissionId: string; assetId: string; partNumber: string }> };

export async function POST(request: Request, { params }: Context) {
  return route(async () => {
    const body = requireObject(await readJson(request));
    const { submissionId, assetId, partNumber: partString } = await params;
    const partNumber = Number(partString);
    assertPartNumber(partNumber);
    const asset = await getSubmissionAssetForUpload(
      submissionId,
      assetId,
      requiredString(body.uploadToken, "uploadToken", 200),
    );
    if (asset.status === "uploaded") {
      throw new ApiError(409, "UPLOAD_ALREADY_COMPLETED", "This media asset has already been completed.");
    }
    await assertSubmissionEventOpen(asset.event_id);
    const configuredPartSize = getRuntimeConfig().UPLOAD_PART_SIZE_BYTES;
    const maxParts = Math.ceil(Number(asset.size_bytes) / configuredPartSize);
    if (partNumber > maxParts) {
      throw new ApiError(400, "INVALID_PART_NUMBER", "Part number exceeds this upload's expected part count.");
    }
    const partSizeBytes = Math.min(
      configuredPartSize,
      Number(asset.size_bytes) - (partNumber - 1) * configuredPartSize,
    );
    return signUploadPart({
      objectKey: asset.object_key,
      uploadId: asset.upload_id,
      partNumber,
      expectedSizeBytes: partSizeBytes,
    });
  });
}
