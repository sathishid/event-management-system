import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { getSuperAdminEmail } from "@/server/env";
import { transaction } from "@/server/db";

const googleCredentials =
  process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
    ? {
        clientId: process.env.AUTH_GOOGLE_ID,
        clientSecret: process.env.AUTH_GOOGLE_SECRET,
      }
    : undefined;

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.AUTH_SECRET,
  providers: googleCredentials ? [Google(googleCredentials)] : [],
  pages: { signIn: "/signin", error: "/signin" },
  session: { strategy: "jwt" },
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider !== "google" || !user.email || !user.email.toLowerCase().endsWith("@gmail.com")) {
        return false;
      }
      const email = user.email.trim().toLowerCase();
      const superAdminEmail = getSuperAdminEmail();
      await transaction(async (client) => {
        if (superAdminEmail === email) {
          await client.query(
            `INSERT INTO app_users (email, name, role, approved)
             VALUES ($1, $2, 'super_admin', TRUE)
             ON CONFLICT (email) DO UPDATE SET
               name = COALESCE(EXCLUDED.name, app_users.name),
               role = 'super_admin', approved = TRUE`,
            [email, user.name ?? null],
          );
          return;
        }
        await client.query(
          `INSERT INTO app_users (email, name, role, approved)
           VALUES ($1, $2, 'user', FALSE)
           ON CONFLICT (email) DO UPDATE SET name = COALESCE(EXCLUDED.name, app_users.name)`,
          [email, user.name ?? null],
        );
      });
      return true;
    },
  },
});
