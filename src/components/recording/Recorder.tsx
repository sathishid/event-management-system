"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/language";
import { type MediaKind, VIDEO_DURATION_LIMIT } from "@/lib/uploads/client";

export type Recording = { blob: Blob; durationSeconds?: number };

export function Recorder({ kind, value, onChange, onBusyChange, disabled }: { kind: MediaKind; value: Recording | null; onChange: (value: Recording | null) => void; onBusyChange: (busy: boolean) => void; disabled?: boolean }) {
  const { language } = useLanguage();
  const ta = language === "ta";
  const [recording, setRecording] = useState(false);
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [waveError, setWaveError] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const liveVideo = useRef<HTMLVideoElement>(null);
  const wave = useRef<HTMLCanvasElement>(null);
  const audioPreview = useRef<HTMLAudioElement>(null);
  const videoPreview = useRef<HTMLVideoElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  function releaseStream() {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      if (recorder.current?.state !== "inactive") recorder.current?.stop();
      releaseStream();
    };
  }, []);

  useEffect(() => {
    if (!value) return;
    const url = URL.createObjectURL(value.blob);
    const element = kind === "audio" ? audioPreview.current : videoPreview.current;
    if (element) element.src = url;
    return () => URL.revokeObjectURL(url);
  }, [kind, value]);

  useEffect(() => {
    if (!ready || !stream.current) return;
    if (liveVideo.current) liveVideo.current.srcObject = stream.current;
    const canvas = wave.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || typeof AudioContext === "undefined") {
      const id = window.setTimeout(() => setWaveError(true), 0);
      return () => window.clearTimeout(id);
    }
    let audio: AudioContext | undefined;
    try {
      audio = new AudioContext();
      const audioContext = audio;
      if (audioContext.state === "suspended") {
        void audioContext.resume().catch((reason) => {
          console.error("Could not resume audio waveform", reason);
          if (mounted.current) setWaveError(true);
        });
      }
      const source = audio.createMediaStreamSource(stream.current);
      const analyser = audio.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const samples = new Uint8Array(analyser.frequencyBinCount);
      let frame = 0;
      const draw = () => {
        analyser.getByteTimeDomainData(samples);
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.strokeStyle = "#b25128";
        context.lineWidth = 3;
        context.beginPath();
        samples.forEach((sample, index) => {
          const x = index * canvas.width / (samples.length - 1);
          const y = sample / 255 * canvas.height;
          if (index === 0) context.moveTo(x, y); else context.lineTo(x, y);
        });
        context.stroke();
        frame = requestAnimationFrame(draw);
      };
      draw();
      return () => {
        cancelAnimationFrame(frame);
        source.disconnect();
        void audioContext.close().catch((reason) => console.error("Could not close audio preview", reason));
      };
    } catch (reason) {
      console.error("Could not start audio waveform", reason);
      if (audio) void audio.close().catch((closeError) => console.error("Could not close audio preview", closeError));
      const id = window.setTimeout(() => setWaveError(true), 0);
      return () => window.clearTimeout(id);
    }
  }, [ready]);

  async function prepare() {
    setError(""); setWaveError(false);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(ta ? "இந்த உலாவியில் பதிவு செய்ய முடியாது. HTTPS பயன்படுத்தவும் அல்லது கோப்பைத் தேர்ந்தெடுக்கவும்." : "Recording is not supported here. Use HTTPS or choose a file.");
      return;
    }
    onBusyChange(true); setPending(true);
    try {
      const captured = await navigator.mediaDevices.getUserMedia({ audio: true, video: kind === "video" ? { facingMode: "user" } : false });
      if (!mounted.current) { captured.getTracks().forEach((track) => track.stop()); return; }
      releaseStream();
      stream.current = captured;
      setReady(true);
    } catch (reason) {
      const name = reason instanceof DOMException ? reason.name : "";
      setError(name === "NotAllowedError" || name === "PermissionDeniedError"
        ? (ta ? "அனுமதி மறுக்கப்பட்டது. கேமரா அல்லது மைக்ரோஃபோன் அனுமதியை வழங்கி மீண்டும் முயலவும்." : "Permission denied. Allow camera or microphone access and try again.")
        : (ta ? "சாதனத்தைத் திறக்க முடியவில்லை. அனுமதிகளைச் சரிபார்க்கவும் அல்லது கோப்பைத் தேர்ந்தெடுக்கவும்." : "Could not open the device. Check permissions or choose a file."));
    } finally {
      if (mounted.current) { onBusyChange(false); setPending(false); }
    }
  }

  function start() {
    const captured = stream.current;
    if (!captured) return;
    setError(""); onChange(null);
    try {
      const current = new MediaRecorder(captured);
      recorder.current = current;
      const chunks: Blob[] = [];
      const started = Date.now();
      let failed = false;
      current.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      current.onerror = () => { failed = true; if (mounted.current) setError(ta ? "பதிவு தோல்வியடைந்தது. மீண்டும் முயலவும்." : "Recording failed. Please try again."); };
      current.onstop = () => {
        releaseStream();
        if (timer.current) clearTimeout(timer.current);
        if (mounted.current) {
          setReady(false); setRecording(false); onBusyChange(false);
          if (!failed && chunks.length) onChange({ blob: new Blob(chunks, { type: current.mimeType || `${kind}/webm` }), durationSeconds: (Date.now() - started) / 1000 });
          else if (!failed) setError(ta ? "பதிவு காலியாக உள்ளது. மீண்டும் முயலவும்." : "The recording was empty. Please try again.");
        }
      };
      current.start();
      onBusyChange(true); setRecording(true);
      if (kind === "video") timer.current = setTimeout(() => { if (current.state === "recording") current.stop(); }, (VIDEO_DURATION_LIMIT - 2) * 1000);
    } catch (reason) {
      console.error("Could not start recording", reason);
      releaseStream(); setReady(false); onBusyChange(false);
      setError(ta ? "பதிவைத் தொடங்க முடியவில்லை. மீண்டும் முயலவும்." : "Could not start recording. Please try again.");
    }
  }

  function selectFile(file: File | undefined) {
    if (!file) return;
    setError(""); onChange(null); releaseStream(); setReady(false);
    if (kind === "audio") { onChange({ blob: file }); return; }
    onBusyChange(true); setPending(true);
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => { const durationSeconds = video.duration; URL.revokeObjectURL(url); if (mounted.current) { onChange({ blob: file, durationSeconds }); onBusyChange(false); setPending(false); } };
    video.onerror = () => { URL.revokeObjectURL(url); if (mounted.current) { setError(ta ? "காணொளி நேரத்தைப் படிக்க முடியவில்லை. வேறு கோப்பைத் தேர்ந்தெடுக்கவும்." : "Could not read the video duration. Choose another file."); onBusyChange(false); setPending(false); } };
    video.src = url;
  }

  return <section className="stack" aria-label={ta ? "பதிவு" : `${kind} recording`}>
    {ready && <>
      {kind === "video" && <video ref={liveVideo} className="media-preview live-preview" autoPlay muted playsInline aria-label={ta ? "நேரலை கேமரா" : "Live camera preview"} />}
      <div className="waveform"><canvas ref={wave} width={600} height={80} aria-hidden="true" /><span>{ta ? "மைக்ரோஃபோன் இயக்கத்தில் உள்ளது" : "Microphone is active"}</span></div>
      {waveError && <p className="helper">{ta ? "ஒலி அலைக் காட்சி கிடைக்கவில்லை; பதிவு செய்யலாம்." : "Waveform unavailable; recording is still available."}</p>}
    </>}
    <div className="inline-actions">
      {!ready && <button type="button" onClick={() => void prepare()} disabled={disabled || pending}>{pending ? (ta ? "தயாராகிறது…" : "Preparing…") : kind === "video" ? (ta ? "கேமராவைத் திற" : "Open camera") : (ta ? "மைக்ரோஃபோனைத் திற" : "Enable microphone")}</button>}
      {ready && !recording && <button type="button" className="button-primary" onClick={start} disabled={disabled}>{ta ? "பதிவைத் தொடங்கு" : "Start recording"}</button>}
      {recording && <><button type="button" onClick={() => recorder.current?.stop()}>{ta ? "பதிவை நிறுத்து" : "Stop recording"}</button><span className="recording-indicator" role="status">{ta ? "பதிவாகிறது…" : "Recording…"}</span></>}
    </div>
    <div className="field"><label htmlFor={`${kind}-file`}>{ta ? "அல்லது கோப்பைத் தேர்ந்தெடுக்கவும்" : `Or choose ${kind === "audio" ? "an audio" : "a video"} file`}</label><input id={`${kind}-file`} type="file" accept={`${kind}/*`} disabled={disabled || recording || pending} onChange={(event) => { selectFile(event.target.files?.[0]); event.target.value = ""; }} /></div>
    {error && <p className="alert" role="alert">{error}</p>}
    {value && (kind === "audio" ? <audio ref={audioPreview} className="media-preview" controls /> : <video ref={videoPreview} className="media-preview" controls playsInline />)}
    {value && !disabled && !recording && <button type="button" onClick={() => onChange(null)}>{ta ? "பதிவை அகற்று" : "Remove recording"}</button>}
  </section>;
}
