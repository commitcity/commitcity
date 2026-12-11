import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { endSession } from "@/data/auth/flow";
import { authRedirect } from "../login/redirect";

export function POST(request: NextRequest): NextResponse {
  return authRedirect(
    endSession({
      origin: request.nextUrl.origin,
      secure: request.nextUrl.protocol === "https:",
    }),
  );
}

export function GET(): NextResponse {
  return NextResponse.json(
    { error: "method-not-allowed" },
    { status: 405, headers: { "Cache-Control": "no-store" } },
  );
}
