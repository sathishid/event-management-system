import { requireSuperAdmin } from "@/server/authz";
import { transaction } from "@/server/db";
import { route, readJson, requireObject, ApiError } from "@/server/http";

type Context = { params: Promise<{ userId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  return route(async () => {
    const actor = await requireSuperAdmin();
    const body = requireObject(await readJson(request));
    if ((body.role !== "user" && body.role !== "admin") || typeof body.approved !== "boolean") {
      throw new ApiError(400, "INVALID_REQUEST", "role must be user or admin and approved must be boolean.");
    }
    const userId = (await params).userId;
    return transaction(async (client) => {
      const current = await client.query<{ id: string; role: string }>(
        `SELECT id, role FROM app_users WHERE id = $1 FOR UPDATE`,
        [userId],
      );
      if (!current.rows[0]) throw new ApiError(404, "USER_NOT_FOUND", "User was not found.");
      if (current.rows[0].role === "super_admin") {
        throw new ApiError(403, "FORBIDDEN", "The seeded super administrator cannot be changed here.");
      }
      const result = await client.query(
        `UPDATE app_users SET role = $2, approved = $3, updated_at = now()
         WHERE id = $1 RETURNING id, email, name, role, approved, created_at`,
        [userId, body.role, body.approved],
      );
      await client.query(
        `INSERT INTO audit_events (actor_id, action, subject_type, subject_id, details)
         VALUES ($1,'user.approval_changed','user',$2,$3::jsonb)`,
        [actor.id, userId, JSON.stringify({ role: body.role, approved: body.approved })],
      );
      return { user: result.rows[0] };
    });
  });
}
