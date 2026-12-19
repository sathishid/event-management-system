import { z } from "zod";

const optionalNonEmpty = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().trim().min(1).optional(),
);

const runtimeSchema = z.object({
  DATABASE_URL: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().url().refine((value) => value.startsWith("postgres://") || value.startsWith("postgresql://"))
      .optional(),
  ),
  APP_BASE_URL: z.string().url().default("http://localhost:3000"),
  AUTH_SECRET: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().min(32).optional(),
  ),
  AUTH_GOOGLE_ID: optionalNonEmpty,
  AUTH_GOOGLE_SECRET: optionalNonEmpty,
  SUPER_ADMIN_EMAIL: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().email().optional(),
  ),
  R2_ACCOUNT_ID: optionalNonEmpty,
  R2_ACCESS_KEY_ID: optionalNonEmpty,
  R2_SECRET_ACCESS_KEY: optionalNonEmpty,
  R2_PRIVATE_BUCKET: optionalNonEmpty,
  R2_PUBLIC_BUCKET: optionalNonEmpty,
  R2_PUBLIC_ASSETS_DOMAIN: z.string().trim().min(1).default("event.kamazhi.co.in"),
  R2_ENDPOINT: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().url().optional(),
  ),
  R2_REGION: z.string().default("auto"),
  R2_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
  UPLOAD_PART_SIZE_BYTES: z.coerce.number().int().min(5 * 1024 * 1024).default(8 * 1024 * 1024),
  MAX_AUDIO_BYTES: z.coerce.number().int().positive().default(20 * 1024 * 1024),
  MAX_VIDEO_BYTES: z.coerce.number().int().positive().default(200 * 1024 * 1024),
  MAX_VIDEO_DURATION_SECONDS: z.coerce.number().int().positive().default(1800),
  MAX_SUBMISSIONS_PER_EVENT: z.coerce.number().int().positive().default(200),
  RATE_LIMIT_UPLOADS_PER_IP_PER_MINUTE: z.coerce.number().int().positive().default(5),
  MAX_SUBMISSIONS_PER_DEVICE_PER_EVENT: z.coerce.number().int().positive().default(2),
  EVENT_TIME_ZONE: z.literal("Asia/Kolkata").default("Asia/Kolkata"),
});

export type RuntimeConfig = z.infer<typeof runtimeSchema>;

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}

export function getRuntimeConfig(): RuntimeConfig {
  const parsed = runtimeSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new ConfigurationError("Runtime environment configuration is invalid.");
  }
  if (process.env.NODE_ENV === "production") {
    const appUrl = new URL(parsed.data.APP_BASE_URL);
    if (appUrl.protocol !== "https:" || appUrl.hostname === "localhost") {
      throw new ConfigurationError("APP_BASE_URL must use HTTPS in production.");
    }
  }
  if (parsed.data.R2_PUBLIC_ASSETS_DOMAIN.includes("://") ||
      parsed.data.R2_PUBLIC_ASSETS_DOMAIN.includes("/")) {
    throw new ConfigurationError("R2_PUBLIC_ASSETS_DOMAIN must be a hostname without a URL path.");
  }
  return parsed.data;
}

export function getDatabaseUrl(): string {
  const value = getRuntimeConfig().DATABASE_URL;
  if (!value) throw new ConfigurationError("DATABASE_URL is not configured.");
  return value;
}

export function getGoogleAuthConfig(): { clientId: string; clientSecret: string; secret: string } {
  const config = getRuntimeConfig();
  if (!config.AUTH_GOOGLE_ID || !config.AUTH_GOOGLE_SECRET || !config.AUTH_SECRET) {
    throw new ConfigurationError("Google OAuth configuration is incomplete.");
  }
  return {
    clientId: config.AUTH_GOOGLE_ID,
    clientSecret: config.AUTH_GOOGLE_SECRET,
    secret: config.AUTH_SECRET,
  };
}

export function getSuperAdminEmail(): string {
  const email = getRuntimeConfig().SUPER_ADMIN_EMAIL?.toLowerCase();
  if (!email || !email.endsWith("@gmail.com")) {
    throw new ConfigurationError("SUPER_ADMIN_EMAIL must be configured as a Gmail address.");
  }
  return email;
}

export function getR2Config() {
  const config = getRuntimeConfig();
  if (!config.R2_ACCOUNT_ID || !config.R2_ACCESS_KEY_ID || !config.R2_SECRET_ACCESS_KEY ||
      !config.R2_PRIVATE_BUCKET || !config.R2_PUBLIC_BUCKET) {
    throw new ConfigurationError("Cloudflare R2 configuration is incomplete.");
  }
  return {
    accountId: config.R2_ACCOUNT_ID,
    accessKeyId: config.R2_ACCESS_KEY_ID,
    secretAccessKey: config.R2_SECRET_ACCESS_KEY,
    privateBucket: config.R2_PRIVATE_BUCKET,
    publicBucket: config.R2_PUBLIC_BUCKET,
    endpoint: config.R2_ENDPOINT ?? `https://${config.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    region: config.R2_REGION,
    signedUrlTtlSeconds: config.R2_SIGNED_URL_TTL_SECONDS,
    publicAssetsDomain: config.R2_PUBLIC_ASSETS_DOMAIN,
    partSizeBytes: config.UPLOAD_PART_SIZE_BYTES,
  };
}
