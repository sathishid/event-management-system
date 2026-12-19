"use client";

import { useEffect, useSyncExternalStore } from "react";

type Language = "ta" | "en";
const key = "song-review-language";
const changeEvent = "song-review-language-changed";
let fallback: Language = "ta";

function getLanguage(): Language {
  try {
    const stored = localStorage.getItem(key);
    return stored === "en" ? "en" : stored === "ta" ? "ta" : fallback;
  } catch {
    return fallback;
  }
}

function subscribe(callback: () => void) {
  window.addEventListener(changeEvent, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(changeEvent, callback);
    window.removeEventListener("storage", callback);
  };
}

export function useLanguage() {
  const language = useSyncExternalStore<Language>(subscribe, getLanguage, () => "ta");
  function setLanguage(next: Language) {
    fallback = next;
    try {
      localStorage.setItem(key, next);
    } catch {
      // The selection remains available for the current page when storage is disabled.
    }
    window.dispatchEvent(new Event(changeEvent));
  }
  return { language, setLanguage };
}

export function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage();
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  return <div className="language-switcher">
    <label htmlFor="app-language">{language === "ta" ? "மொழி" : "Language"}</label>
    <select id="app-language" value={language} onChange={(event) => setLanguage(event.target.value === "en" ? "en" : "ta")}>
      <option value="ta">தமிழ்</option>
      <option value="en">English (India)</option>
    </select>
  </div>;
}
