import { requireAdmin } from "@/server/authz";
import { query } from "@/server/db";
import { route } from "@/server/http";

export async function GET() {
  return route(async () => {
    await requireAdmin();
    const users = await query(
      `SELECT id, email, name, role, approved, created_at FROM app_users ORDER BY created_at`,
    );
    return { users };
  });
}
