export function isEventOpen(
  endsAt: Date,
  now: Date = new Date(),
): boolean {
  return now.getTime() < endsAt.getTime();
}
