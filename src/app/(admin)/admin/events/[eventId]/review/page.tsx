import AdminWorkspace from "@/components/admin/AdminWorkspace";

export default async function EventReviewPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  return <AdminWorkspace view="review" eventId={eventId} />;
}
