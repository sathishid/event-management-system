"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/language";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
export function PwaStatus() {
  const { language } = useLanguage();
  const ta = language === "ta";
  const [online, setOnline] = useState(true);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [install, setInstall] = useState<InstallEvent | null>(null);
  const [workerUnavailable, setWorkerUnavailable] = useState(false);
  const updating = useRef(false);
  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    updateOnline(); window.addEventListener("online", updateOnline); window.addEventListener("offline", updateOnline);
    const beforeInstall = (event: Event) => { event.preventDefault(); setInstall(event as InstallEvent); };
    window.addEventListener("beforeinstallprompt", beforeInstall);
    const installed = () => setInstall(null); window.addEventListener("appinstalled", installed);
    let registration: ServiceWorkerRegistration | undefined;
    let active = true;
    let onUpdate: (() => void) | undefined;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").then((reg) => {
        if (!active) return;
        registration = reg;
        if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);
        onUpdate = () => {
          const worker = reg.installing;
          worker?.addEventListener("statechange", () => { if (active && worker.state === "installed" && navigator.serviceWorker.controller) setWaiting(worker); });
        };
        reg.addEventListener("updatefound", onUpdate);
      }).catch(() => {
        if (active) setWorkerUnavailable(true);
      });
    }
    const controllerChanged = () => {
      if (updating.current) {
        updating.current = false;
        window.location.reload();
      }
    };
    navigator.serviceWorker?.addEventListener("controllerchange", controllerChanged);
    return () => { active = false; window.removeEventListener("online", updateOnline); window.removeEventListener("offline", updateOnline); window.removeEventListener("beforeinstallprompt", beforeInstall); window.removeEventListener("appinstalled", installed); if (registration && onUpdate) registration.removeEventListener("updatefound", onUpdate); navigator.serviceWorker?.removeEventListener("controllerchange", controllerChanged); };
  }, []);
  return <>
    {!online && <div className="offline-banner" role="status">{ta ? "இணையம் இல்லை. பதிவைச் சமர்ப்பிக்க இணைய இணைப்பு தேவை." : "You are offline. An internet connection is required to submit or upload recordings."}</div>}
    {workerUnavailable && <div className="offline-banner" role="status">{ta ? "நிறுவல் மற்றும் இணையமில்லா வசதிகள் கிடைக்கவில்லை. இணையத்துடன் தளத்தைப் பயன்படுத்தலாம்." : "Install and offline-app features are unavailable. The site still works while you are online."}</div>}
    {waiting && <div className="offline-banner" role="status">{ta ? "புதிய பதிப்பு உள்ளது. புதுப்பிக்கும் முன் பதிவேற்றத்தை முடித்து மாற்றங்களைச் சேமிக்கவும்." : "An update is available. Finish your upload and save any changes before updating."} <button type="button" onClick={() => { updating.current = true; waiting.postMessage({ type: "SKIP_WAITING" }); }}>{ta ? "புதுப்பி" : "Update and reload"}</button></div>}
    {install && <div className="offline-banner">{ta ? "எளிதாகப் பயன்படுத்த இந்தச் செயலியை நிறுவவும்." : "Install this app for easy access."} <button type="button" onClick={async () => {
      try {
        await install.prompt();
        await install.userChoice;
        setInstall(null);
      } catch {
        setWorkerUnavailable(true);
        setInstall(null);
      }
    }}>{ta ? "நிறுவு" : "Install app"}</button></div>}
  </>;
}
