import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { beginGitHubLogin } from "@/data/auth/flow";
import { authRedirect } from "../redirect";

/** Starts GitHub OAuth. GET is refused so a prefetch cannot send the visitor to GitHub. */
export function POST(request: NextRequest): NextResponse {
  return authRedirect(
    beginGitHubLogin({
      env: process.env,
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
