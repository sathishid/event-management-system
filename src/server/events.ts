import { randomBytes } from "node:crypto";
import { getRuntimeConfig } from "@/server/env";
import { query, transaction } from "@/server/db";
import { ApiError } from "@/server/http";
import type { AuthUser } from "@/server/authz";

type EventRow = {
  id: string;
  group_id: string;
  slug: string;
  title: string;
  description: string;
  starts_at: Date;
  ends_at: Date;
  poster_key: string | null;
};

function posterUrl(key: string | null): string | null {
  if (!key) return null;
  return `https://${getRuntimeConfig().R2_PUBLIC_ASSETS_DOMAIN}/${key}`;
}

export function publicEvent(event: EventRow, now = new Date()) {
  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    description: event.description,
    startsAt: new Date(event.starts_at).toISOString(),
    endsAt: new Date(event.ends_at).toISOString(),
    posterUrl: posterUrl(event.poster_key),
    isOpen: new Date(event.ends_at).getTime() > now.getTime(),
  };
}

export async function findPublicEvent(slug: string) {
  const rows = await query<EventRow>(
    `SELECT id, group_id, slug, title, description, starts_at, ends_at, poster_key
     FROM events WHERE slug = $1`,
    [slug],
  );
  if (!rows[0]) throw new ApiError(404, "EVENT_NOT_FOUND", "Event was not found.");
  return publicEvent(rows[0]);
}

export async function listAdminEvents() {
  const rows = await query<EventRow>(
    `SELECT id, group_id, slug, title, description, starts_at, ends_at, poster_key
     FROM events ORDER BY starts_at DESC`,
  );
  return rows.map((row) => ({ ...publicEvent(row), shareUrl: `${getRuntimeConfig().APP_BASE_URL}/events/${row.slug}` }));
}

function slugBase(title: string): string {
  return title.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "event";
}

export async function createEvent(input: {
  title: string; description: string; startsAt: Date; endsAt: Date; actor: AuthUser;
}) {
  if (input.endsAt <= input.startsAt) {
    throw new ApiError(400, "INVALID_EVENT_RANGE", "Event end must be after its start.");
  }
  const id = crypto.randomUUID();
  const slug = `${slugBase(input.title)}-${randomBytes(4).toString("hex")}`;
  const rows = await transaction(async (client) => {
    const groups = await client.query<{ id: string }>("SELECT id FROM groups ORDER BY created_at LIMIT 1");
    const group = groups.rows[0];
    if (!group) throw new ApiError(503, "DATABASE_NOT_INITIALIZED", "The default group has not been initialized.");
    const result = await client.query<EventRow>(
      `INSERT INTO events (id, group_id, created_by, slug, title, description, starts_at, ends_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id, group_id, slug, title, description, starts_at, ends_at, poster_key`,
      [id, group.id, input.actor.id, slug, input.title, input.description, input.startsAt, input.endsAt],
    );
    await client.query(
      `INSERT INTO audit_events (actor_id, action, subject_type, subject_id)
       VALUES ($1,'event.created','event',$2)`,
      [input.actor.id, id],
    );
    return result.rows[0];
  });
  return { ...publicEvent(rows), shareUrl: `${getRuntimeConfig().APP_BASE_URL}/events/${slug}` };
}

export async function getAdminEvent(id: string) {
  const rows = await query<EventRow>(
    `SELECT id, group_id, slug, title, description, starts_at, ends_at, poster_key FROM events WHERE id = $1`,
    [id],
  );
  if (!rows[0]) throw new ApiError(404, "EVENT_NOT_FOUND", "Event was not found.");
  return { ...publicEvent(rows[0]), shareUrl: `${getRuntimeConfig().APP_BASE_URL}/events/${rows[0].slug}` };
}

export async function updateEvent(id: string, patch: Partial<{
  title: string; description: string; startsAt: Date; endsAt: Date; posterKey: string;
}>, actor: AuthUser) {
  return transaction(async (client) => {
    const oldResult = await client.query<EventRow>(
      `SELECT id, group_id, slug, title, description, starts_at, ends_at, poster_key
       FROM events WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const old = oldResult.rows[0];
    if (!old) throw new ApiError(404, "EVENT_NOT_FOUND", "Event was not found.");
    const startsAt = patch.startsAt ?? new Date(old.starts_at);
    const endsAt = patch.endsAt ?? new Date(old.ends_at);
    if (endsAt <= startsAt) throw new ApiError(400, "INVALID_EVENT_RANGE", "Event end must be after its start.");
    const result = await client.query<EventRow>(
      `UPDATE events SET title = $2, description = $3, starts_at = $4, ends_at = $5,
       poster_key = $6, updated_at = now() WHERE id = $1
       RETURNING id, group_id, slug, title, description, starts_at, ends_at, poster_key`,
      [id, patch.title ?? old.title, patch.description ?? old.description, startsAt, endsAt, patch.posterKey ?? old.poster_key],
    );
    await client.query(
      `INSERT INTO audit_events (actor_id, action, subject_type, subject_id)
       VALUES ($1,'event.updated','event',$2)`,
      [actor.id, id],
    );
    return { ...publicEvent(result.rows[0]), shareUrl: `${getRuntimeConfig().APP_BASE_URL}/events/${old.slug}` };
  });
}
