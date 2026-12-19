import type { Metadata, Viewport } from "next";
import { PwaStatus } from "@/components/pwa/PwaStatus";
import { LanguageSwitcher } from "@/lib/language";
import "./globals.css";

export const metadata: Metadata = {
  title: "Devotional Song Review",
  description: "Record devotional songs and review event submissions.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Song Review",
  },
};

export const viewport: Viewport = {
  themeColor: "#f8f6f1",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ta">
      <body><LanguageSwitcher /><PwaStatus />{children}</body>
    </html>
  );
}
