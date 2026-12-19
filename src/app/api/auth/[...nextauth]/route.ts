import { handlers } from "@/auth";
import type { NextRequest } from "next/server";
import { getGoogleAuthConfig, getSuperAdminEmail } from "@/server/env";
import { errorResponse } from "@/server/http";

async function configuredHandler(request: NextRequest, handler: (request: NextRequest) => Promise<Response>) {
  try {
    getGoogleAuthConfig();
    getSuperAdminEmail();
    return await handler(request);
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET = (request: NextRequest) => configuredHandler(request, handlers.GET);
export const POST = (request: NextRequest) => configuredHandler(request, handlers.POST);
