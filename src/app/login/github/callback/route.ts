import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { STATE_COOKIE, completeGitHubLogin } from "@/data/auth/flow";
import { authRedirect } from "../../redirect";

/** GitHub redirects the browser here with `code` and `state`. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams, origin, protocol } = request.nextUrl;
  return authRedirect(
    await completeGitHubLogin({
      env: process.env,
      origin,
      secure: protocol === "https:",
      code: searchParams.get("code"),
      state: searchParams.get("state"),
      expectedState: request.cookies.get(STATE_COOKIE)?.value ?? null,
      oauthError: searchParams.get("error"),
      now: Date.now(),
      fetch: globalThis.fetch,
    }),
  );
}
