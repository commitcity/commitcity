import { NextResponse } from "next/server";
import type { AuthResponse } from "@/data/auth/flow";

/**
 * Applies a sign-in result. `httpOnly` and `SameSite=Lax` are set here, not by
 * the caller, so a session cookie cannot be left readable to page scripts.
 */
export function authRedirect(result: AuthResponse): NextResponse {
  if (result.kind === "bad-origin") {
    return NextResponse.json(
      { error: "bad-origin" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const response = NextResponse.redirect(result.location, result.status);
  response.headers.set("Cache-Control", "no-store");
  for (const item of result.cookies) {
    response.cookies.set(item.name, item.value, {
      httpOnly: true,
      sameSite: "lax",
      secure: item.secure,
      path: item.path,
      maxAge: item.maxAge,
    });
  }
  return response;
}
