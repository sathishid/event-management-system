"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Recorder, type Recording } from "./Recorder";
import { newUploadSession, uploadRecordings, validateMedia, UploadError, type MediaKind } from "@/lib/uploads/client";
import { useLanguage } from "@/lib/language";

type EventDetails = { title: string; description: string; startsAt: string; endsAt: string; posterUrl: string | null; isOpen: boolean };
type SubmissionStatus = { signedIn: boolean; submitted: boolean };

function date(value: string, language: "ta" | "en") {
  const result = new Date(value);
  return Number.isNaN(result.valueOf()) ? value : new Intl.DateTimeFormat(language === "ta" ? "ta-IN" : "en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(result);
}

function deviceId() {
  const createId = () => {
    if (!globalThis.crypto?.getRandomValues) throw new Error("A secure browser connection is required to submit.");
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  };
  try { const existing = localStorage.getItem("song-review-device"); if (existing) return existing; const id = createId(); localStorage.setItem("song-review-device", id); return id; } catch { return createId(); }
}

function mediaIssue(issue: string, ta: boolean) {
  if (!ta) return issue;
  if (issue.includes("empty")) return "பதிவு காலியாக உள்ளது.";
  if (issue.includes("valid")) return "செல்லுபடியாகும் ஒலி அல்லது காணொளிக் கோப்பைத் தேர்ந்தெடுக்கவும்.";
  if (issue.includes("20 MB")) return "ஒலிப்பதிவு 20 MB-க்குள் இருக்க வேண்டும்.";
  if (issue.includes("200 MB")) return "காணொளி 200 MB-க்குள் இருக்க வேண்டும்.";
  if (issue.includes("duration")) return "காணொளியின் நேரத்தைக் கண்டறிய முடியவில்லை.";
  if (issue.includes("30 minutes")) return "காணொளி 30 நிமிடங்களுக்குள் இருக்க வேண்டும்.";
  return "பதிவைச் சரிபார்த்து மீண்டும் முயலவும்.";
}

export function EventPage({ slug }: { slug: string }) {
  const { language } = useLanguage();
  const ta = language === "ta";
  const [event, setEvent] = useState<EventDetails | null>(null);
  const [status, setStatus] = useState<SubmissionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusError, setStatusError] = useState(false);
  const [posterError, setPosterError] = useState(false);
  const [name, setName] = useState("");
  const [place, setPlace] = useState("");
  const [kind, setKind] = useState<MediaKind>("audio");
  const [media, setMedia] = useState<Recording | null>(null);
  const [busy, setBusy] = useState(false);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [started, setStarted] = useState(false);
  const [done, setDone] = useState(false);
  const [progress, setProgress] = useState(0);
  const session = useRef(newUploadSession());
  const id = useRef("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/events/${encodeURIComponent(slug)}`, { cache: "no-store", signal: controller.signal }).then(async (response) => {
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.event) throw new Error(data?.error?.message || "Could not load this event.");
      setEvent(data.event);
    }).catch((reason) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load this event."); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    fetch(`/api/events/${encodeURIComponent(slug)}/submission-status`, { cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Could not check submission status.");
      const data = await response.json();
      if (typeof data.signedIn !== "boolean" || typeof data.submitted !== "boolean") throw new Error("Invalid submission status.");
      setStatus(data);
    }).catch((reason) => { if (!controller.signal.aborted) { console.error("Could not check submission status", reason); setStatusError(true); } });
    return () => controller.abort();
  }, [slug]);

  async function submit(form: React.FormEvent) {
    form.preventDefault(); setError("");
    if (!name.trim() || !place.trim()) { setError(ta ? "உங்கள் பெயரையும் ஊரையும் உள்ளிடவும்." : "Please enter your name and place."); return; }
    if (recordingBusy) { setError(ta ? "சமர்ப்பிக்கும் முன் பதிவை முடிக்கவும்." : "Finish recording before submitting."); return; }
    if (!media) { setError(ta ? "ஒரு ஒலி அல்லது காணொளிப் பதிவைத் தேர்ந்தெடுக்கவும்." : "Please record or choose an audio or video recording."); return; }
    const issue = validateMedia(kind, media.blob, media.durationSeconds);
    if (issue) { setError(mediaIssue(issue, ta)); return; }
    if (!navigator.onLine) { setError(ta ? "இணையம் இல்லை. பதிவேற்ற இணையத்துடன் இணையவும்." : "You are offline. Reconnect before uploading."); return; }
    setStarted(true); setBusy(true);
    try {
      if (!id.current) id.current = deviceId();
      await uploadRecordings({ slug, name: name.trim(), place: place.trim(), deviceId: id.current, recordings: [
        { kind, media: media.blob, durationSeconds: media.durationSeconds },
      ], session: session.current, onProgress: (_, n) => setProgress(Math.round(n * 100)) });
      setDone(true);
    } catch (reason) {
      console.error("Submission upload failed", reason);
      if (reason instanceof UploadError && reason.code === "ACCOUNT_ALREADY_SUBMITTED") {
        setError(ta ? "இந்தக் கணக்கில் ஏற்கனவே பதிவு சமர்ப்பிக்கப்பட்டுள்ளது." : "This account has already submitted to this event.");
      } else if (reason instanceof UploadError && reason.code === "EVENT_CLOSED") {
        setError(ta ? "இந்த நிகழ்வின் பதிவுகள் நிறைவடைந்தன." : "This event is no longer accepting submissions.");
      } else if (reason instanceof UploadError && reason.code === "DEVICE_SUBMISSION_LIMIT") {
        setError(ta ? "இந்தச் சாதனத்திற்கான நிகழ்வுப் பதிவு வரம்பை அடைந்துவிட்டீர்கள்." : "This device has reached the submission limit for this event.");
      } else if (reason instanceof UploadError && reason.code === "EVENT_SUBMISSION_LIMIT") {
        setError(ta ? "இந்த நிகழ்வின் பதிவு வரம்பு நிறைவடைந்தது." : "This event has reached its submission limit.");
      } else if (reason instanceof UploadError && reason.code === "IP_UPLOAD_LIMIT") {
        setError(ta ? "அதிக பதிவேற்ற முயற்சிகள். சிறிது நேரம் கழித்து முயலவும்." : "Too many upload attempts. Please try again shortly.");
      } else {
        setError(ta ? "பதிவேற்றம் முடியவில்லை. இந்தப் பக்கத்தைத் திறந்து வைத்து மீண்டும் முயலவும்." : `${reason instanceof Error ? reason.message : "Upload failed."} Keep this page open and retry to resume.`);
      }
    } finally { setBusy(false); }
  }

  return <main className="page-shell stack">
    <header className="page-header"><div><p className="eyebrow">{ta ? "பக்திப் பாடல் சமூகம்" : "Devotional community"}</p><h1>{event?.title || (ta ? "நிகழ்வுப் பதிவு" : "Event recording")}</h1></div><Link className="button" href={`/events/${encodeURIComponent(slug)}/videos`}>{ta ? "நிகழ்வுக் காணொளிகள்" : "View event videos"}</Link></header>
    {loading && <p role="status">{ta ? "நிகழ்வு ஏற்றப்படுகிறது…" : "Loading event…"}</p>}
    {event && <section className="panel stack" aria-label={ta ? "நிகழ்வு விவரங்கள்" : "Event details"}>
      {event.posterUrl && !posterError && <Image className="poster" src={event.posterUrl} alt={ta ? "நிகழ்வு விளம்பரப் படம்" : "Event poster"} width={1200} height={800} unoptimized onError={() => setPosterError(true)} />}
      {posterError && <p className="alert" role="status">{ta ? "நிகழ்வுப் படத்தை ஏற்ற முடியவில்லை. அமைப்பாளரைத் தொடர்பு கொள்ளவும்." : "The event poster could not be loaded. Please contact the organizer."}</p>}
      <p>{event.description}</p><p className="helper">{date(event.startsAt, language)} – {date(event.endsAt, language)} ({ta ? "இந்திய நேரம்" : "India time"})</p>
      <p>{event.isOpen ? (ta ? "பதிவுகள் வரவேற்கப்படுகின்றன." : "Submissions are open.") : (ta ? "பதிவுகள் நிறைவடைந்தன." : "Submissions are closed.")}</p>
    </section>}
    {error && <p className="alert" role="alert">{error}</p>}
    {statusError && <p className="alert" role="alert">{ta ? "சமர்ப்பிப்பு நிலையைச் சரிபார்க்க முடியவில்லை. பக்கத்தைப் புதுப்பிக்கவும்." : "Could not check submission status. Please reload the page."}</p>}
    {event && !status && !statusError && <p role="status">{ta ? "சமர்ப்பிப்பு நிலை சரிபார்க்கப்படுகிறது…" : "Checking submission status…"}</p>}
    {(done || status?.submitted) && <div className="success" role="status">{done ? (ta ? "உங்கள் பதிவு பதிவேற்றப்பட்டது. நன்றி!" : "Your recording has been uploaded. Thank you!") : (ta ? "இந்த நிகழ்விற்கு நீங்கள் ஏற்கனவே பதிவு சமர்ப்பித்துவிட்டீர்கள்." : "You have already submitted to this event.")}</div>}
    {event?.isOpen && status && !status.submitted && !done && <form className="panel stack" onSubmit={submit}>
      <div><h2>{ta ? "உங்கள் பாடலைப் பகிருங்கள்" : "Share your song"}</h2><p className="helper">{ta ? "கணக்கு தேவையில்லை. ஒரு ஒலி (20 MB வரை) அல்லது காணொளி (200 MB, 30 நிமிடங்கள் வரை) பதிவைத் தேர்ந்தெடுக்கவும். பதிவேற்றம் முடியும் வரை பக்கத்தைத் திறந்து வைக்கவும்." : "No account is needed. Choose one audio (up to 20 MB) or video (up to 200 MB and 30 minutes). Keep this page open until upload finishes."}</p>
        {!status.signedIn && <p className="helper">{ta ? "உங்கள் கணக்கில் சமர்ப்பிப்பு நிலையைப் பார்க்க, பதிவு செய்வதற்கு முன் உள்நுழையவும்." : "Sign in before submitting if you want to track this submission with your account."} <a href={`/api/auth/signin?callbackUrl=${encodeURIComponent(`/events/${slug}`)}`}>{ta ? "உள்நுழைக" : "Sign in"}</a></p>}
      </div>
      <div className="field"><label htmlFor="participant-name">{ta ? "உங்கள் பெயர்" : "Your name"}</label><input id="participant-name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} disabled={started} autoComplete="name" /></div>
      <div className="field"><label htmlFor="participant-place">{ta ? "உங்கள் ஊர்" : "Your place"}</label><input id="participant-place" required maxLength={120} value={place} onChange={(e) => setPlace(e.target.value)} disabled={started} autoComplete="address-level2" /></div>
      <fieldset disabled={started || recordingBusy} className="recording-choice"><legend>{ta ? "பதிவு வகையைத் தேர்ந்தெடுக்கவும்" : "Choose recording type"}</legend>
        {(["audio", "video"] as const).map((option) => <label key={option}><input type="radio" name="media-kind" value={option} checked={kind === option} onChange={() => { setMedia(null); setKind(option); }} /> {option === "audio" ? (ta ? "ஒலி" : "Audio") : (ta ? "காணொளி" : "Video")}</label>)}
      </fieldset>
      <Recorder key={kind} kind={kind} value={media} onChange={setMedia} onBusyChange={setRecordingBusy} disabled={started} />
      {started && <p role="status">{ta ? "பதிவேற்றம்" : "Upload"}: {progress}%{busy && (ta ? " — பக்கத்தைத் திறந்து வைக்கவும்." : " — please keep this page open.")}</p>}
      <div className="form-actions"><button className="button-primary" disabled={busy || recordingBusy} type="submit">{busy ? (ta ? "பதிவேற்றப்படுகிறது…" : "Uploading…") : started ? (ta ? "மீண்டும் பதிவேற்று" : "Retry upload") : (ta ? "பதிவைச் சமர்ப்பி" : "Submit recording")}</button></div>
      {started && !busy && <p className="helper">{ta ? "வேறு விவரங்களுடன் தொடங்க, பக்கத்தைப் புதுப்பிக்கவும். புதுப்பித்த பின் இந்தப் பதிவேற்றத்தைத் தொடர முடியாது." : "To start over with different details or recordings, reload this page. Incomplete uploads cannot be resumed after reloading."}</p>}
    </form>}
    <p className="helper">{ta ? "iPhone அல்லது iPad-ல் Share → Add to Home Screen என்பதைப் பயன்படுத்தவும். Android-ல் நிறுவல் அறிவிப்பு அல்லது உலாவி மெனுவைப் பயன்படுத்தவும்." : "On iPhone or iPad, use Share → Add to Home Screen. On supported Android browsers, use the install prompt or browser menu."}</p>
  </main>;
}
