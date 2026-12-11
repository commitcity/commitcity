import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GITHUB_TOKEN_URL, GITHUB_USER_URL } from "@/data/github/oauth";
import { STATE_COOKIE, createOAuthState } from "@/data/auth/flow";
import { SESSION_COOKIE, verifySession } from "@/data/auth/session";
import { GET as callback } from "./github/callback/route";
import { GET as startGet, POST as startPost } from "./github/route";
import { GET as logoutGet, POST as logoutPost } from "../logout/route";

const SECRET = "test-session-secret-at-least-32-chars";
const ACCESS_TOKEN = "gho_test_access_token";
const ENV_KEYS = ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "AUTH_SECRET"] as const;

async function withEnv(
  env: Partial<Record<(typeof ENV_KEYS)[number], string>>,
  run: () => Promise<void>,
) {
  const saved = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of ENV_KEYS) {
    const value = env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    await run();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sign-in routes", () => {
  it("does not start OAuth on GET, and names GITHUB_CLIENT_SECRET when it is the one missing", async () => {
    const get = await startGet();
    expect(get.status).toBe(405);
    expect(get.headers.get("location")).toBeNull();

    await withEnv({ GITHUB_CLIENT_ID: "Iv1.test", AUTH_SECRET: SECRET }, async () => {
      const response = await startPost(
        new NextRequest("http://localhost:3000/login/github", { method: "POST" }),
      );
      expect(response.status).toBe(303);
      const location = response.headers.get("location") ?? "";
      expect(location).toContain("missing=GITHUB_CLIENT_SECRET");
      expect(location).not.toContain("github.com");
      expect(response.headers.get("set-cookie")).toBeNull();
    });
  });

  it("sets an httpOnly state cookie and, on callback, an httpOnly session that verifies", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", (async (url: string, init?: RequestInit) => {
      calls.push(String(url));
      if (url === GITHUB_TOKEN_URL) {
        const body = JSON.parse(String(init?.body)) as {
          client_secret?: string;
          code?: string;
          redirect_uri?: string;
        };
        if (
          body.client_secret !== "test-client-secret" ||
          body.code !== "good-code" ||
          body.redirect_uri !== "https://commitcity.example/login/github/callback"
        ) {
          return Response.json({ error: "rejected" });
        }
        return Response.json({ access_token: ACCESS_TOKEN, token_type: "bearer", scope: "" });
      }
      if (url === GITHUB_USER_URL) {
        const authorization = new Headers(init?.headers).get("authorization");
        if (authorization !== `Bearer ${ACCESS_TOKEN}`) return Response.json({}, { status: 401 });
        return Response.json({
          id: 8675309,
          login: "mona-lisa",
          name: "Mona Lisa",
          avatar_url: "https://avatars.githubusercontent.com/u/8675309?v=4",
        });
      }
      return Response.json({ message: "no" }, { status: 500 });
    }) as typeof globalThis.fetch);

    await withEnv(
      {
        GITHUB_CLIENT_ID: "Iv1.test",
        GITHUB_CLIENT_SECRET: "test-client-secret",
        AUTH_SECRET: SECRET,
      },
      async () => {
        const started = await startPost(
          new NextRequest("https://commitcity.example/login/github", { method: "POST" }),
        );
        const setCookie = started.headers.getSetCookie().join("\n");
        expect(started.headers.get("location")).toContain(
          "https://github.com/login/oauth/authorize",
        );
        expect(setCookie.toLowerCase()).toContain("httponly");
        expect(setCookie.toLowerCase()).toContain("samesite=lax");
        expect(setCookie).toContain("Secure");
        expect(setCookie).not.toContain("test-client-secret");

        const state = started.cookies.get(STATE_COOKIE)?.value;
        expect(state).toBeTruthy();
        expect(new URL(started.headers.get("location") ?? "").searchParams.get("state")).toBe(
          state,
        );
        const finished = await callback(
          new NextRequest(
            `https://commitcity.example/login/github/callback?code=good-code&state=${state ?? ""}`,
            { headers: { cookie: `${STATE_COOKIE}=${state ?? ""}` } },
          ),
        );
        expect(calls).toEqual([GITHUB_TOKEN_URL, GITHUB_USER_URL]);
        expect(finished.headers.get("location")).toBe("https://commitcity.example/u/mona-lisa");
        const finishedCookies = finished.headers.getSetCookie().join("\n");
        expect(finishedCookies.toLowerCase()).toContain("httponly");
        expect(finishedCookies).not.toContain(ACCESS_TOKEN);
        const session = finished.cookies.get(SESSION_COOKIE)?.value;
        expect(verifySession(session, SECRET, Date.now())?.login).toBe("mona-lisa");
      },
    );
  });

  it("does not call GitHub when the callback state does not match the cookie", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", (async (url: string) => {
      calls.push(String(url));
      return Response.json({});
    }) as typeof globalThis.fetch);

    await withEnv(
      {
        GITHUB_CLIENT_ID: "Iv1.test",
        GITHUB_CLIENT_SECRET: "test-client-secret",
        AUTH_SECRET: SECRET,
      },
      async () => {
        const response = await callback(
          new NextRequest(
            `https://commitcity.example/login/github/callback?code=good-code&state=${createOAuthState()}`,
            { headers: { cookie: `${STATE_COOKIE}=${createOAuthState()}` } },
          ),
        );
        expect(calls).toEqual([]);
        expect(response.headers.get("location")).toContain("error=state");
        expect(response.cookies.get(SESSION_COOKIE)).toBeUndefined();
      },
    );
  });
});

describe("logout route", () => {
  it("clears the session on POST and refuses GET", async () => {
    expect((await logoutGet()).status).toBe(405);
    const response = await logoutPost(
      new NextRequest("https://commitcity.example/logout", { method: "POST" }),
    );
    expect(response.headers.get("location")).toBe("https://commitcity.example/login");
    const setCookie = response.headers.getSetCookie().join("\n");
    expect(setCookie).toContain(SESSION_COOKIE);
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie).toMatch(/Max-Age=0/i);
  });
});
