import { NextResponse } from "next/server";
import { ConfigurationError } from "./env";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) } },
      { status: error.status },
    );
  }
  if (error instanceof ConfigurationError) {
    return NextResponse.json(
      { error: { code: "CONFIGURATION_ERROR", message: error.message } },
      { status: 503 },
    );
  }
  console.error("API request failed", error);
  return NextResponse.json(
    { error: { code: "SERVICE_UNAVAILABLE", message: "The service is temporarily unavailable." } },
    { status: 503 },
  );
}

export async function route<T>(handler: () => Promise<T>): Promise<NextResponse> {
  try {
    const value = await handler();
    return value instanceof NextResponse ? value : NextResponse.json(value);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
}

export function requireObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(400, "INVALID_REQUEST", "Request body must be a JSON object.");
  }
  return value as Record<string, unknown>;
}

export function requiredString(value: unknown, name: string, maxLength = 500): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.trim().length > maxLength) {
    throw new ApiError(400, "INVALID_REQUEST", `${name} is required and must be at most ${maxLength} characters.`);
  }
  return value.trim();
}

export function parseDate(value: unknown, name: string): Date {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    throw new ApiError(400, "INVALID_REQUEST", `${name} must be a valid ISO-8601 timestamp.`);
  }
  return new Date(value);
}
