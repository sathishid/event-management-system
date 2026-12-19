export type MediaKind = "audio" | "video";
export const AUDIO_LIMIT = 20 * 1024 * 1024;
export const VIDEO_LIMIT = 200 * 1024 * 1024;
export const VIDEO_DURATION_LIMIT = 30 * 60;

export function validateMedia(kind: MediaKind, media: Blob, durationSeconds?: number): string | null {
  if (!media.size) return `The ${kind} recording is empty.`;
  if (!media.type.startsWith(`${kind}/`)) return `Choose a valid ${kind} recording.`;
  if (media.size > (kind === "audio" ? AUDIO_LIMIT : VIDEO_LIMIT)) return `${kind === "audio" ? "Audio" : "Video"} must be ${kind === "audio" ? "20" : "200"} MB or smaller.`;
  if (kind === "video" && (durationSeconds == null || !Number.isFinite(durationSeconds) || durationSeconds <= 0)) return "Could not determine the video duration. Please choose another video.";
  if (kind === "video" && durationSeconds! > VIDEO_DURATION_LIMIT) return "Video must be 30 minutes or shorter.";
  return null;
}

type Asset = { assetId: string; kind: MediaKind; partSizeBytes: number };
type Initiation = { submissionId: string; uploadToken: string; assets: Asset[] };
type Part = { partNumber: number; etag: string };
export type UploadSession = { initiation?: Initiation; parts: Record<MediaKind, Part[]>; completed: boolean };
export const newUploadSession = (): UploadSession => ({ parts: { audio: [], video: [] }, completed: false });

export class UploadError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = "UploadError";
  }
}

async function jsonRequest<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new UploadError(data?.error?.message || `Request failed (${response.status}). Please try again.`, data?.error?.code);
  if (!data || typeof data !== "object") throw new Error("The server returned an invalid response.");
  return data as T;
}

export async function uploadRecordings(options: {
  slug: string; name: string; place: string; deviceId: string;
  recordings: { kind: MediaKind; media: Blob; durationSeconds?: number }[]; session: UploadSession;
  onProgress?: (kind: MediaKind, fraction: number) => void;
}): Promise<void> {
  const { slug, name, place, deviceId, recordings, session, onProgress } = options;
  if (recordings.length !== 1) throw new Error("Choose exactly one audio or video recording.");
  for (const { kind, media, durationSeconds } of recordings) {
    const error = validateMedia(kind, media, durationSeconds);
    if (error) throw new Error(error);
  }
  if (session.completed) return;
  if (!session.initiation) {
    const descriptors = Object.fromEntries(recordings.map(({ kind, media, durationSeconds }) => [kind, {
      contentType: media.type.split(";")[0].trim(), sizeBytes: media.size, ...(durationSeconds != null ? { durationSeconds: Math.ceil(durationSeconds) } : {}),
    }]));
    const result = await jsonRequest<Initiation>(`/api/events/${encodeURIComponent(slug)}/submissions/initiate`, { name, place, deviceId, media: descriptors });
    if (!result.submissionId || !result.uploadToken || !Array.isArray(result.assets) || recordings.some(({ kind }) => !result.assets.some((asset) => asset.kind === kind && asset.assetId && Number.isSafeInteger(asset.partSizeBytes) && asset.partSizeBytes > 0))) throw new Error("The server returned invalid upload details.");
    session.initiation = result;
  }
  const { submissionId, uploadToken, assets } = session.initiation;
  for (const { kind, media } of recordings) {
    const asset = assets.find((item) => item.kind === kind)!;
    const parts = session.parts[kind];
    const totalParts = Math.ceil(media.size / asset.partSizeBytes);
    let uploaded = parts.reduce((sum, part) => sum + Math.min(asset.partSizeBytes, media.size - (part.partNumber - 1) * asset.partSizeBytes), 0);
    onProgress?.(kind, uploaded / media.size);
    for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
      if (parts.some((part) => part.partNumber === partNumber)) continue;
      const signed = await jsonRequest<{ url: string }>(`/api/submissions/${encodeURIComponent(submissionId)}/assets/${encodeURIComponent(asset.assetId)}/parts/${partNumber}/url`, { uploadToken });
      if (!signed.url) throw new Error("The server did not provide an upload URL.");
      const chunk = media.slice((partNumber - 1) * asset.partSizeBytes, partNumber * asset.partSizeBytes);
      const response = await fetch(signed.url, { method: "PUT", body: chunk, credentials: "omit", cache: "no-store" });
      if (!response.ok) throw new Error(`Upload part ${partNumber} failed (${response.status}). Please retry.`);
      const etag = response.headers.get("ETag");
      if (!etag) throw new Error("The upload service did not expose the ETag header. Please contact the organizer.");
      parts.push({ partNumber, etag });
      uploaded += chunk.size;
      onProgress?.(kind, uploaded / media.size);
    }
  }
  const result = await jsonRequest<{ status: string }>(`/api/submissions/${encodeURIComponent(submissionId)}/complete`, { uploadToken, assets: recordings.map(({ kind }) => ({ assetId: assets.find((asset) => asset.kind === kind)!.assetId, parts: [...session.parts[kind]].sort((a, b) => a.partNumber - b.partNumber) })) });
  if (result.status !== "uploaded") throw new Error("The submission is not complete yet.");
  session.completed = true;
}
