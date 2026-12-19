export type AdminFailureKind =
  | "unauthenticated"
  | "forbidden"
  | "unavailable"
  | "request";

export class AdminApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly kind: AdminFailureKind,
  ) {
    super(message);
    this.name = "AdminApiError";
  }
}

export function classifyAdminStatus(status: number): AdminFailureKind {
  if (status === 401) return "unauthenticated";
  if (status === 403) return "forbidden";
  if (status === 503) return "unavailable";
  return "request";
}

export async function adminRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      cache: "no-store",
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new AdminApiError(
      "The service could not be reached. Check your connection and try again.",
      503,
      "unavailable",
    );
  }

  if (response.status === 204) {
    if (!response.ok) {
      throw new AdminApiError(
        "The request could not be completed.",
        response.status,
        classifyAdminStatus(response.status),
      );
    }
    return undefined as T;
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    payload = undefined;
  }

  if (!response.ok) {
    const body = payload as
      | { error?: { message?: string } }
      | undefined;
    throw new AdminApiError(
      body?.error?.message ??
        (response.status === 503
          ? "The admin service is temporarily unavailable."
          : "The request could not be completed."),
      response.status,
      classifyAdminStatus(response.status),
    );
  }

  return payload as T;
}

export function kolkataInputToIso(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) throw new Error("Enter a valid date and time.");

  const [, year, month, day, hour, minute] = match;
  const localAsUtc = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
  );
  const utc = new Date(localAsUtc - (5 * 60 + 30) * 60_000);
  const formatted = formatKolkataInput(utc.toISOString());
  if (formatted !== value) throw new Error("Enter a valid date and time.");
  return utc.toISOString();
}

export function formatKolkataInput(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

export function formatKolkataDate(value: string, language: "ta" | "en" = "en"): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date not available";
  return new Intl.DateTimeFormat(language === "ta" ? "ta-IN" : "en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(date);
}
