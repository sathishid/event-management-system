import { ApiError } from "./http";

export type MediaKind = "audio" | "video";
export type AuthorizationUser = {
  id: string;
  email: string;
  role: "user" | "admin" | "super_admin";
  approved: boolean;
};

export function validateMedia(
  kind: unknown,
  contentType: unknown,
  sizeBytes: unknown,
  durationSeconds: unknown,
  limits: { maxAudioBytes: number; maxVideoBytes: number; maxVideoDurationSeconds: number },
): asserts kind is MediaKind {
  if (kind !== "audio" && kind !== "video") {
    throw new ApiError(400, "INVALID_MEDIA_KIND", "Media kind must be audio or video.");
  }
  const types = kind === "audio"
    ? ["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav"]
    : ["video/webm", "video/mp4", "video/quicktime"];
  if (typeof contentType !== "string" || !types.includes(contentType)) {
    throw new ApiError(400, "UNSUPPORTED_MEDIA_TYPE", "The media content type is not supported.");
  }
  const maxBytes = kind === "audio" ? limits.maxAudioBytes : limits.maxVideoBytes;
  if (!Number.isSafeInteger(sizeBytes) || (sizeBytes as number) < 1 || (sizeBytes as number) > maxBytes) {
    throw new ApiError(413, "MEDIA_SIZE_LIMIT", `Media exceeds the ${kind} size limit.`, { maxBytes });
  }
  if (kind === "video" && (
    typeof durationSeconds !== "number" || !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0 || durationSeconds > limits.maxVideoDurationSeconds
  )) {
    throw new ApiError(400, "VIDEO_DURATION_LIMIT", "Video duration must be between 1 second and 30 minutes.");
  }
}

export function buildSubmissionObjectKey(groupId: string, eventId: string, submissionId: string, kind: MediaKind): string {
  const uuid = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
  if (!uuid.test(groupId) || !uuid.test(eventId) || !uuid.test(submissionId)) {
    throw new ApiError(400, "INVALID_IDENTIFIER", "Unable to generate a safe storage key.");
  }
  const extension = kind === "audio" ? "audio" : "video";
  return `submissions/${groupId}/${eventId}/${submissionId}/${extension}`;
}

export function assertPartNumber(value: number): void {
  if (!Number.isInteger(value) || value < 1 || value > 10_000) {
    throw new ApiError(400, "INVALID_PART_NUMBER", "Multipart part number must be between 1 and 10000.");
  }
}

export function assertUploadedObjectMetadata(
  expectedSizeBytes: number,
  expectedContentType: string,
  actualSizeBytes: number | undefined,
  actualContentType: string | undefined,
): void {
  if (actualSizeBytes !== expectedSizeBytes || actualContentType !== expectedContentType) {
    throw new ApiError(
      400,
      "UPLOADED_OBJECT_MISMATCH",
      "Uploaded media does not match the declared size or type.",
    );
  }
}

export function assertSubmissionCapacity(
  eventCount: number,
  deviceCount: number,
  maxEventCount: number,
  maxDeviceCount: number,
): void {
  if (eventCount >= maxEventCount) {
    throw new ApiError(429, "EVENT_SUBMISSION_LIMIT", "This event has reached its submission limit.");
  }
  if (deviceCount >= maxDeviceCount) {
    throw new ApiError(429, "DEVICE_SUBMISSION_LIMIT", "This device has reached its submission limit for this event.");
  }
}

export function assertRequiredMediaSelection(media: readonly MediaKind[]): void {
  if (media.length !== 1 || (media[0] !== "audio" && media[0] !== "video")) {
    throw new ApiError(400, "INVALID_MEDIA", "A submission requires exactly one audio or video asset.");
  }
}

export function assertAccountSubmissionAllowed(
  existingStatus: "initiated" | "partial" | "uploaded" | "failed" | null,
): void {
  if (existingStatus === "uploaded") {
    throw new ApiError(
      409,
      "ACCOUNT_ALREADY_SUBMITTED",
      "This account already has a submission for this event.",
    );
  }
}

export function submissionStatusForAssets(
  statuses: readonly ("initiated" | "uploaded" | "failed")[],
): "initiated" | "partial" | "uploaded" | "failed" {
  if (statuses.length === 0 || statuses.every((status) => status === "failed")) return "failed";
  if (statuses.every((status) => status === "uploaded")) return "uploaded";
  if (statuses.some((status) => status === "uploaded")) return "partial";
  return "initiated";
}

export function isRateLimitExceeded(requestCount: number, limit: number): boolean {
  return requestCount > limit;
}

export function assertAdminAuthorization(user: AuthorizationUser): void {
  if (!user.approved || (user.role !== "admin" && user.role !== "super_admin")) {
    throw new ApiError(403, "FORBIDDEN", "Approved administrator access is required.");
  }
}

export function assertSuperAdminAuthorization(user: AuthorizationUser): void {
  assertAdminAuthorization(user);
  if (user.role !== "super_admin") {
    throw new ApiError(403, "FORBIDDEN", "Super administrator access is required.");
  }
}
