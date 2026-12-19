"use client";

import Link from "next/link";
import { useLanguage } from "@/lib/language";

export default function HomePage() {
  const { language } = useLanguage();
  const ta = language === "ta";
  return (
    <main className="home-shell">
      <section className="home-card">
        <p className="eyebrow">{ta ? "பக்திப் பாடல் சமூகம்" : "Devotional community"}</p>
        <h1>{ta ? "பாடல் பதிவு மற்றும் மதிப்பீடு" : "Song Recording & Review"}</h1>
        <p className="lead">
          {ta ? "நிகழ்வு இணைப்பைப் பகிர்ந்து, பக்திப் பாடலைப் பதிவு செய்து, உங்கள் கைபேசியில் மதிப்பீடு செய்யுங்கள்." : "Share an event link, record a devotional song, and review submissions from your phone."}
        </p>
        <div className="home-actions">
          <Link className="button button-primary" href="/admin">
            {ta ? "நிர்வாகி உள்நுழைவு" : "Admin sign in"}
          </Link>
        </div>
        <p className="helper">
          {ta ? "பாடலைச் சமர்ப்பிக்க, அமைப்பாளர் பகிர்ந்த நிகழ்வு இணைப்பைத் திறக்கவும்." : "To submit a recording, open the event link shared by your organizer."}
        </p>
      </section>
    </main>
  );
}
