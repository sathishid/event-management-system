import AdminWorkspace from "@/components/admin/AdminWorkspace";

export default async function EditEventPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  return <AdminWorkspace view="event-edit" eventId={eventId} />;
}
