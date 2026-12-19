import { createHmac } from "node:crypto";
import { getRuntimeConfig } from "@/server/env";
import { query } from "@/server/db";
import { ApiError } from "@/server/http";
import { isRateLimitExceeded } from "@/server/policy";

export function hashIdentifier(value: string): string {
  const config = getRuntimeConfig();
  const secret = config.AUTH_SECRET ?? config.DATABASE_URL;
  if (!secret) throw new ApiError(503, "CONFIGURATION_ERROR", "Rate-limit hashing is not configured.");
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function clientIp(request: Request): string {
  const cloudflare = request.headers.get("cf-connecting-ip");
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  const candidate = cloudflare ?? forwarded ?? "unknown";
  return candidate.slice(0, 100);
}

export async function enforceIpUploadLimit(ipHash: string): Promise<void> {
  const max = getRuntimeConfig().RATE_LIMIT_UPLOADS_PER_IP_PER_MINUTE;
  const rows = await query<{ request_count: number }>(
    `INSERT INTO upload_rate_limits (ip_hash, window_start, request_count)
     VALUES ($1, date_trunc('minute', now()), 1)
     ON CONFLICT (ip_hash, window_start)
     DO UPDATE SET request_count = upload_rate_limits.request_count + 1
     RETURNING request_count`,
    [ipHash],
  );
  if (isRateLimitExceeded(Number(rows[0]?.request_count), max)) {
    throw new ApiError(429, "IP_UPLOAD_LIMIT", "Upload rate limit exceeded. Try again in a minute.");
  }
}
