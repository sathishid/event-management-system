import { getRuntimeConfig } from "@/server/env";
import { route, readJson, requireObject, requiredString, ApiError } from "@/server/http";
import { getOptionalUser } from "@/server/authz";
import { validateMedia } from "@/server/policy";
import { clientIp, hashIdentifier } from "@/server/rate-limit";
import { createSubmission } from "@/server/submissions";

type Context = { params: Promise<{ slug: string }> };

export async function POST(request: Request, { params }: Context) {
  return route(async () => {
    const body = requireObject(await readJson(request));
    const config = getRuntimeConfig();
    let rawMedia: unknown[];
    if (Array.isArray(body.media)) {
      rawMedia = body.media;
    } else if (body.media && typeof body.media === "object" && !Array.isArray(body.media)) {
      const mediaObject = body.media as Record<string, unknown>;
      if (Object.hasOwn(mediaObject, "audio") || Object.hasOwn(mediaObject, "video")) {
        if (Object.keys(mediaObject).some((key) => key !== "audio" && key !== "video")) {
          throw new ApiError(400, "INVALID_MEDIA", "media accepts audio and optional video only.");
        }
        rawMedia = (["audio", "video"] as const)
          .filter((kind) => Object.hasOwn(mediaObject, kind))
          .map((kind) => mediaObject[kind] && typeof mediaObject[kind] === "object"
            ? { ...(mediaObject[kind] as Record<string, unknown>), kind }
            : mediaObject[kind]);
      } else {
        rawMedia = [mediaObject];
      }
    } else {
      rawMedia = [body.media];
    }
    if (rawMedia.length < 1 || rawMedia.length > 2) {
      throw new ApiError(400, "INVALID_MEDIA", "A submission requires exactly one audio or video asset.");
    }
    const media = rawMedia.map((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new ApiError(400, "INVALID_MEDIA", "Each media asset must be a JSON object.");
      }
      const asset = value as Record<string, unknown>;
      validateMedia(asset.kind, asset.contentType, asset.sizeBytes, asset.durationSeconds, {
        maxAudioBytes: config.MAX_AUDIO_BYTES,
        maxVideoBytes: config.MAX_VIDEO_BYTES,
        maxVideoDurationSeconds: config.MAX_VIDEO_DURATION_SECONDS,
      });
      return {
        kind: asset.kind as "audio" | "video",
        contentType: asset.contentType as string,
        sizeBytes: asset.sizeBytes as number,
        durationSeconds: asset.durationSeconds as number | undefined,
      };
    });
    const deviceId = requiredString(body.deviceId, "deviceId", 200);
    if (deviceId.length < 8) throw new ApiError(400, "INVALID_DEVICE_ID", "deviceId must contain at least 8 characters.");
    const user = await getOptionalUser();
    const result = await createSubmission({
      slug: (await params).slug,
      name: requiredString(body.name, "name", 120),
      place: requiredString(body.place, "place", 120),
      media,
      deviceId,
      ipHash: hashIdentifier(clientIp(request)),
      accountUserId: user?.id ?? null,
    });
    return result;
  });
}
