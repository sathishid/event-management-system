import { afterEach, describe, expect, it, vi } from "vitest";
import { AUDIO_LIMIT, VIDEO_DURATION_LIMIT, newUploadSession, uploadRecordings, validateMedia, UploadError } from "./client";

const blob = (size: number, type: string) => new Blob([new Uint8Array(size)], { type });
afterEach(() => vi.unstubAllGlobals());

describe("media validation", () => {
  it("rejects empty or oversized audio and invalid or overlong video", () => {
    expect(validateMedia("audio", blob(0, "audio/webm"))).toMatch(/empty/);
    expect(validateMedia("audio", blob(AUDIO_LIMIT + 1, "audio/webm"))).toMatch(/20 MB/);
    expect(validateMedia("video", blob(1, "video/webm"), Infinity)).toMatch(/duration/);
    expect(validateMedia("video", blob(1, "video/webm"), VIDEO_DURATION_LIMIT + 1)).toMatch(/30 minutes/);
    expect(validateMedia("video", blob(1, "video/webm"), VIDEO_DURATION_LIMIT)).toBeNull();
  });
});

describe("multipart upload", () => {
  it("resumes a video-only upload without resending completed parts", async () => {
    let fail = true;
    const calls: { url: string; body: unknown }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
      calls.push({ url: input, body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body });
      if (input.endsWith("/initiate")) return Response.json({ submissionId: "s", uploadToken: "token", assets: [{ assetId: "v", kind: "video", partSizeBytes: 2 }] });
      if (input.endsWith("/url")) return Response.json({ url: `https://storage.example/v/${input.split("/").at(-2)}` });
      if (input === "https://storage.example/v/2" && fail) { fail = false; throw new Error("offline"); }
      if (input.startsWith("https://storage.example/")) return new Response(null, { status: 200, headers: { ETag: '"part"' } });
      if (input.endsWith("/complete")) return Response.json({ submissionId: "s", status: "uploaded" });
      throw new Error(`Unexpected request ${input}`);
    }));
    const session = newUploadSession();
    const options = { slug: "event", name: "Singer", place: "Town", deviceId: "device-id", recordings: [
      { kind: "video" as const, media: blob(3, "video/webm"), durationSeconds: 2 },
    ], session };
    await expect(uploadRecordings(options)).rejects.toThrow("offline");
    expect(session.parts.video).toHaveLength(1);
    await uploadRecordings(options);
    expect(calls.filter(({ url }) => url.endsWith("/initiate"))).toHaveLength(1);
    expect(calls.filter(({ url }) => url === "https://storage.example/v/1")).toHaveLength(1);
    expect(calls.find(({ url }) => url.endsWith("/initiate"))?.body).toMatchObject({ media: { video: { durationSeconds: 2 } } });
    expect(calls.find(({ url }) => url.endsWith("/complete"))?.body).toEqual({ uploadToken: "token", assets: [
      { assetId: "v", parts: [{ partNumber: 1, etag: '"part"' }, { partNumber: 2, etag: '"part"' }] },
    ] });
    expect(session.completed).toBe(true);
  });

  it("rejects empty or mixed audio and video selections before uploading", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const base = { slug: "event", name: "Singer", place: "Town", deviceId: "device-id", session: newUploadSession() };
    await expect(uploadRecordings({ ...base, recordings: [] })).rejects.toThrow(/exactly one/);
    await expect(uploadRecordings({ ...base, recordings: [
      { kind: "audio", media: blob(1, "audio/webm") },
      { kind: "video", media: blob(1, "video/webm"), durationSeconds: 1 },
    ] })).rejects.toThrow(/exactly one/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("preserves the server error code when initiation is rejected", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(
      { error: { code: "ACCOUNT_ALREADY_SUBMITTED", message: "Already submitted." } },
      { status: 409 },
    )));
    await expect(uploadRecordings({
      slug: "event", name: "Singer", place: "Town", deviceId: "device-id",
      recordings: [{ kind: "audio", media: blob(1, "audio/webm") }], session: newUploadSession(),
    })).rejects.toMatchObject({ name: "UploadError", code: "ACCOUNT_ALREADY_SUBMITTED" } satisfies Partial<UploadError>);
  });

  it("retries finalization without resending uploaded parts", async () => {
    let completions = 0;
    let puts = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: string) => {
      if (input.endsWith("/initiate")) return Response.json({ submissionId: "s", uploadToken: "token", assets: [{ assetId: "a", kind: "audio", partSizeBytes: 4 }] });
      if (input.endsWith("/url")) return Response.json({ url: "https://storage.example/part" });
      if (input.startsWith("https://storage.example/")) { puts++; return new Response(null, { headers: { ETag: '"part"' } }); }
      if (input.endsWith("/complete")) {
        completions++;
        if (completions === 1) throw new Error("offline");
        return Response.json({ submissionId: "s", status: "uploaded" });
      }
      throw new Error(`Unexpected request ${input}`);
    }));
    const options = { slug: "event", name: "Singer", place: "Town", deviceId: "device-id", recordings: [{ kind: "audio" as const, media: blob(2, "audio/webm") }], session: newUploadSession() };
    await expect(uploadRecordings(options)).rejects.toThrow("offline");
    await uploadRecordings(options);
    expect(puts).toBe(1);
    expect(completions).toBe(2);
    expect(options.session.completed).toBe(true);
  });
});
