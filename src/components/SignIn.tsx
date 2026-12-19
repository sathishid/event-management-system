"use client";

import Link from "next/link";
import { signIn } from "next-auth/react";
import { useState } from "react";
import { useLanguage } from "@/lib/language";

export function SignIn({ callbackUrl, error }: { callbackUrl: string; error?: string }) {
  const { language } = useLanguage();
  const ta = language === "ta";
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  async function start() {
    setFailed(false);
    setBusy(true);
    try {
      await signIn("google", { redirectTo: callbackUrl });
    } catch (reason) {
      console.error("Could not start Google sign-in", reason);
      setFailed(true);
      setBusy(false);
    }
  }
  return <main className="home-shell"><section className="home-card stack">
    <h1>{ta ? "உள்நுழைக" : "Sign in"}</h1>
    <p>{ta ? "தொடர உங்கள் Gmail கணக்கைப் பயன்படுத்தவும்." : "Use your Gmail account to continue."}</p>
    {(error || failed) && <p className="alert" role="alert">{ta ? "உள்நுழைய முடியவில்லை. மீண்டும் முயலவும்; சிக்கல் தொடர்ந்தால் அமைப்பாளரைத் தொடர்பு கொள்ளவும்." : "Sign-in failed. Please try again or contact the organizer if the problem continues."}</p>}
    <button className="button-primary" type="button" disabled={busy} onClick={() => void start()}>{busy ? (ta ? "காத்திருக்கவும்…" : "Please wait…") : (ta ? "Google மூலம் உள்நுழைக" : "Continue with Google")}</button>
    <Link href="/">{ta ? "முகப்புக்குத் திரும்பு" : "Back to home"}</Link>
  </section></main>;
}
