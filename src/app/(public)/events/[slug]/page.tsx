import type { Metadata } from "next";
import { EventPage } from "@/components/recording/EventPage";
import { findPublicEvent } from "@/server/events";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  try {
    const event = await findPublicEvent((await params).slug);
    return {
      title: event.title,
      description: event.description,
      openGraph: {
        title: event.title,
        description: event.description,
        ...(event.posterUrl ? { images: [event.posterUrl] } : {}),
      },
    };
  } catch {
    return { title: "Event recording", description: "Share a devotional song." };
  }
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  return <EventPage slug={slug} />;
}
