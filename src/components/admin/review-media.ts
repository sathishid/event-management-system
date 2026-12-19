export type MediaKind = "audio" | "video";

export type ReviewMedia = {
  assetId: string;
  kind: MediaKind;
  contentType: string;
  sizeBytes: number;
  durationSeconds: number | null;
  status?: string;
};

export function playableMedia(media: ReviewMedia[]): ReviewMedia[] {
  return media.filter(
    (asset) =>
      (asset.kind === "audio" || asset.kind === "video") &&
      Boolean(asset.assetId) &&
      (!asset.status || asset.status === "uploaded"),
  );
}

export function playbackPath(submissionId: string, assetId: string): string {
  return `/api/submissions/${encodeURIComponent(submissionId)}/assets/${encodeURIComponent(assetId)}/playback`;
}
