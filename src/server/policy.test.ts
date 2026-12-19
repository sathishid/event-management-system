import { describe, expect, it } from "vitest";
import { ApiError } from "./http";
import {
  assertAccountSubmissionAllowed,
  assertPartNumber,
  assertRequiredMediaSelection,
  assertSubmissionCapacity,
  assertUploadedObjectMetadata,
  buildSubmissionObjectKey,
  isRateLimitExceeded,
  submissionStatusForAssets,
  validateMedia,
} from "./policy";

const limits = {
  maxAudioBytes: 20 * 1024 * 1024,
  maxVideoBytes: 200 * 1024 * 1024,
  maxVideoDurationSeconds: 1800,
};

describe("submission policies", () => {
  it("accepts size and duration limits exactly at their boundaries", () => {
    expect(() => validateMedia("audio", "audio/webm", limits.maxAudioBytes, undefined, limits)).not.toThrow();
    expect(() => validateMedia("video", "video/webm", limits.maxVideoBytes, 1800, limits)).not.toThrow();
  });

  it("rejects media beyond size or duration limits", () => {
    expect(() => validateMedia("audio", "audio/webm", limits.maxAudioBytes + 1, undefined, limits))
      .toThrowError(ApiError);
    expect(() => validateMedia("video", "video/webm", 1, 1801, limits)).toThrowError(ApiError);
  });

  it("enforces event and per-device counts before creating another submission", () => {
    expect(() => assertSubmissionCapacity(199, 1, 200, 2)).not.toThrow();
    expect(() => assertSubmissionCapacity(200, 0, 200, 2)).toThrowError(/submission limit/i);
    expect(() => assertSubmissionCapacity(0, 2, 200, 2)).toThrowError(/device/i);
  });

  it("requires exactly one media asset, audio or video", () => {
    expect(() => assertRequiredMediaSelection(["audio"])).not.toThrow();
    expect(() => assertRequiredMediaSelection(["video"])).not.toThrow();
    expect(() => assertRequiredMediaSelection([])).toThrowError(ApiError);
    expect(() => assertRequiredMediaSelection(["audio", "video"])).toThrowError(ApiError);
    expect(() => assertRequiredMediaSelection(["audio", "audio"])).toThrowError(ApiError);
  });

  it("allows replacing incomplete account submissions but blocks completed ones", () => {
    expect(() => assertAccountSubmissionAllowed(null)).not.toThrow();
    expect(() => assertAccountSubmissionAllowed("initiated")).not.toThrow();
    expect(() => assertAccountSubmissionAllowed("partial")).not.toThrow();
    expect(() => assertAccountSubmissionAllowed("failed")).not.toThrow();
    expect(() => assertAccountSubmissionAllowed("uploaded")).toThrowError(/already has a submission/i);
  });

  it("completes the participant submission only after every selected asset is uploaded", () => {
    expect(submissionStatusForAssets(["uploaded"])).toBe("uploaded");
    expect(submissionStatusForAssets(["uploaded", "initiated"])).toBe("partial");
    expect(submissionStatusForAssets(["initiated", "initiated"])).toBe("initiated");
  });

  it("allows exactly the configured per-IP rate and rejects the next request", () => {
    expect(isRateLimitExceeded(5, 5)).toBe(false);
    expect(isRateLimitExceeded(6, 5)).toBe(true);
  });

  it("accepts only valid multipart part numbers and generates constrained keys", () => {
    expect(() => assertPartNumber(1)).not.toThrow();
    expect(() => assertPartNumber(10_001)).toThrowError(ApiError);
    expect(buildSubmissionObjectKey(
      "b46c6e7c-8154-46da-a344-82f6c0486a14",
      "d4507e57-65dc-471d-8be3-3cef6bd0df14",
      "20c9b7a3-e027-4e31-b803-820e73df2701",
      "video",
    )).toMatch(/^submissions\/[a-f0-9-]+\/[a-f0-9-]+\/[a-f0-9-]+\/video$/);
  });

  it("rejects completed storage objects whose actual size or media type differs from the declaration", () => {
    expect(() => assertUploadedObjectMetadata(1024, "audio/webm", 1024, "audio/webm")).not.toThrow();
    expect(() => assertUploadedObjectMetadata(1024, "audio/webm", 1025, "audio/webm"))
      .toThrowError(/declared size or type/i);
    expect(() => assertUploadedObjectMetadata(1024, "audio/webm", 1024, "video/webm"))
      .toThrowError(/declared size or type/i);
  });

});
