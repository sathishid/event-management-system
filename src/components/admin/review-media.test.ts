import { describe, expect, it } from "vitest";
import { playableMedia, playbackPath, type ReviewMedia } from "./review-media";

const audio: ReviewMedia = {
  assetId: "audio/one",
  kind: "audio",
  contentType: "audio/webm",
  sizeBytes: 123,
  durationSeconds: null,
  status: "uploaded",
};
const video: ReviewMedia = {
  assetId: "video/two",
  kind: "video",
  contentType: "video/webm",
  sizeBytes: 456,
  durationSeconds: 30,
  status: "uploaded",
};

describe("participant review media", () => {
  it("keeps required audio and optional video together with distinct playback requests", () => {
    expect(playableMedia([audio, video]).map((asset) => asset.kind)).toEqual([
      "audio",
      "video",
    ]);
    expect(playbackPath("one/participant", audio.assetId)).toBe(
      "/api/submissions/one%2Fparticipant/assets/audio%2Fone/playback",
    );
    expect(playbackPath("one/participant", video.assetId)).toBe(
      "/api/submissions/one%2Fparticipant/assets/video%2Ftwo/playback",
    );
  });

  it("supports audio-only submissions and does not play an unfinished asset", () => {
    expect(playableMedia([audio])).toEqual([audio]);
    expect(playableMedia([audio, { ...video, status: "initiated" }])).toEqual([
      audio,
    ]);
  });

});
