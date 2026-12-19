"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/language";

type Video = { submissionId: string; name: string; place: string; assets: { assetId: string; kind: "audio" | "video"; status: string }[] };
export function VideoList({ slug }: { slug: string }) {
  const { language } = useLanguage();
  const ta = language === "ta";
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [error, setError] = useState(""); const [signIn, setSignIn] = useState(false);
  const [playing, setPlaying] = useState<{ id: string; url: string } | null>(null);
  const [loadingId, setLoadingId] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/events/${encodeURIComponent(slug)}/videos`, { cache: "no-store", signal: controller.signal }).then(async (response) => {
      const data = await response.json().catch(() => null);
      if (!response.ok) { if (response.status === 401 || response.status === 403) setSignIn(true); throw new Error(data?.error?.message || "Could not load videos."); }
      if (!Array.isArray(data?.videos)) throw new Error("Video listing is unavailable.");
      setVideos(data.videos);
    }).catch((reason) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load videos."); });
    return () => controller.abort();
  }, [slug]);
  async function play(id: string, assetId: string) {
    setError(""); setLoadingId(id); setPlaying(null);
    try {
      const response = await fetch(`/api/submissions/${encodeURIComponent(id)}/assets/${encodeURIComponent(assetId)}/playback`, { cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.url) throw new Error(data?.error?.message || "Could not play this video.");
      setPlaying({ id, url: data.url });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not play this video."); }
    finally { setLoadingId(""); }
  }
  return <main className="page-shell stack">
    <header className="page-header"><div><p className="eyebrow">{ta ? "பதிவுசெய்த பங்கேற்பாளர்கள்" : "Registered participants"}</p><h1>{ta ? "நிகழ்வுக் காணொளிகள்" : "Event videos"}</h1></div><Link className="button" href={`/events/${encodeURIComponent(slug)}`}>{ta ? "நிகழ்வுக்குத் திரும்பு" : "Back to event"}</Link></header>
    <p className="helper">{ta ? "பதிவேற்றப்பட்ட காணொளிகளைப் பதிவுசெய்த பயனர்கள் பார்க்கலாம். இணைய இணைப்பு தேவை." : "Videos are available to registered users as soon as they are uploaded. An internet connection is required."}</p>
    {error && <p className="alert" role="alert">{ta ? (signIn ? "காணொளிகளைப் பார்க்க உள்நுழையவும்." : "காணொளியை ஏற்ற முடியவில்லை. மீண்டும் முயலவும்.") : error}</p>}
    {signIn && <a className="button" href={`/api/auth/signin?callbackUrl=${encodeURIComponent(`/events/${slug}/videos`)}`}>{ta ? "காணொளிகளைப் பார்க்க உள்நுழைக" : "Sign in to view videos"}</a>}
    {!videos && !error && <p role="status">{ta ? "காணொளிகள் ஏற்றப்படுகின்றன…" : "Loading videos…"}</p>}
    {videos?.length === 0 && <p>{ta ? "இதுவரை காணொளிகள் பதிவேற்றப்படவில்லை." : "No videos have been uploaded yet."}</p>}
    {videos?.map((video) => <article className="submission-card stack" key={video.submissionId}>
      <h2>{video.name}</h2><p>{video.place}</p>
      <div>{video.assets?.filter((asset) => asset.kind === "video" && asset.status === "uploaded").map((asset) => <button key={asset.assetId} type="button" disabled={!!loadingId} onClick={() => void play(video.submissionId, asset.assetId)}>{loadingId === video.submissionId ? (ta ? "ஏற்றப்படுகிறது…" : "Loading video…") : (ta ? "காணொளியை இயக்கு" : "Play video")}</button>)}</div>
      {playing?.id === video.submissionId && <video className="media-preview" controls playsInline src={playing.url} onError={() => setError("Playback failed or the link expired. Select Play video to try again.")}>{ta ? "காணொளியை இயக்க முடியவில்லை." : "Video playback is unavailable."}</video>}
    </article>)}
  </main>;
}
