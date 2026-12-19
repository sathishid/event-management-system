import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    default: "நிர்வாகம் · Devotional Song Review",
    template: "%s · Devotional Song Review",
  },
  robots: { index: false, follow: false },
};

export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
