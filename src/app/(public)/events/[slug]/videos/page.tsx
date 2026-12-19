import { VideoList } from "@/components/recording/VideoList";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <VideoList slug={slug} />;
}
