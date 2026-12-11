import { describe, expect, it } from "vitest";
import { GITHUB_AUTHORIZE_URL, GITHUB_TOKEN_URL, GITHUB_USER_URL } from "@/data/github/oauth";
import { SESSION_COOKIE, SESSION_TTL_MS, verifySession } from "./session";
import {
  STATE_COOKIE,
  beginGitHubLogin,
  completeGitHubLogin,
  createOAuthState,
  endSession,
  siteOrigin,
  type AuthResponse,
} from "./flow";

const SECRET = "test-session-secret-at-least-32-chars";
const ACCESS_TOKEN = "gho_test_access_token";
const NOW = Date.parse("2026-12-11T12:00:00.000Z");
const ORIGIN = "http://localhost:3000";

const READY = {
  GITHUB_CLIENT_ID: "Iv1.test",
  GITHUB_CLIENT_SECRET: "test-client-secret",
  AUTH_SECRET: SECRET,
};

function redirect(result: AuthResponse) {
  if (result.kind !== "redirect") throw new Error(result.kind);
  return result;
}

function githubFetch(login = "mona-lisa") {
  const calls: string[] = [];
  const fakeFetch = (async (url: string, init?: RequestInit) => {
    calls.push(String(url));
    if (url === GITHUB_TOKEN_URL) {
      const body = JSON.parse(String(init?.body)) as { client_secret?: string; code?: string };
      if (body.client_secret !== READY.GITHUB_CLIENT_SECRET || body.code !== "good-code") {
        return Response.json({
          error: "bad_verification_code",
          error_description: "super-secret-detail",
        });
      }
      return Response.json({ access_token: ACCESS_TOKEN, token_type: "bearer", scope: "" });
    }
    if (url === GITHUB_USER_URL) {
      return Response.json({
        id: 8675309,
        login,
        name: "Mona Lisa",
        avatar_url: "https://avatars.githubusercontent.com/u/8675309?v=4",
        email: "mona@example.com",
      });
    }
    throw new Error(`unexpected url ${url}`);
  }) as typeof globalThis.fetch;
  return { fetch: fakeFetch, calls };
}

describe("siteOrigin", () => {
  it("keeps http(s) origins and rejects userinfo and other schemes", () => {
    expect(siteOrigin("https://commitcity.example/login")).toBe("https://commitcity.example");
    expect(siteOrigin("http://localhost:3000")).toBe("http://localhost:3000");
    expect(siteOrigin("https://user:pass@commitcity.example")).toBeNull();
    expect(siteOrigin("javascript:alert(1)")).toBeNull();
  });
});

describe("beginGitHubLogin", () => {
  it("stops and names the missing OAuth settings instead of redirecting to GitHub", () => {
    const result = redirect(beginGitHubLogin({ env: {}, origin: ORIGIN, secure: false }));
    expect(result.location).toContain("/login?");
    expect(result.location).toContain("error=missing-config");
    expect(result.location).toContain("missing=GITHUB_CLIENT_ID");
    expect(result.location).toContain("missing=GITHUB_CLIENT_SECRET");
    expect(result.location).toContain("missing=AUTH_SECRET");
    expect(result.location).not.toContain("github.com");
    expect(result.cookies).toEqual([]);
  });

  it("names a too-short session secret", () => {
    const result = redirect(
      beginGitHubLogin({
        env: { ...READY, AUTH_SECRET: "short" },
        origin: ORIGIN,
        secure: false,
      }),
    );
    expect(result.location).toContain("short=AUTH_SECRET");
    expect(result.location).not.toContain("github.com");
  });

  it("sends the browser to GitHub with a state cookie and no client secret", () => {
    const result = redirect(beginGitHubLogin({ env: READY, origin: ORIGIN, secure: false }));
    const url = new URL(result.location);
    expect(`${url.origin}${url.pathname}`).toBe(GITHUB_AUTHORIZE_URL);
    expect(url.searchParams.get("client_secret")).toBeNull();
    expect(url.searchParams.has("scope")).toBe(false);
    expect(url.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/login/github/callback",
    );
    const state = result.cookies[0];
    expect(state).toMatchObject({
      name: STATE_COOKIE,
      path: "/login/github/callback",
      maxAge: 600,
      secure: false,
    });
    expect(url.searchParams.get("state")).toBe(state?.value);
    expect(createOAuthState()).not.toBe(createOAuthState());
  });

  it("rejects an origin that is not http(s)", () => {
    expect(beginGitHubLogin({ env: READY, origin: "javascript:alert(1)", secure: false })).toEqual({
      kind: "bad-origin",
    });
  });
});

describe("completeGitHubLogin", () => {
  it("does not call GitHub when the secret is missing or the state does not match", async () => {
    const state = createOAuthState();
    const missing = githubFetch();
    const missingResult = redirect(
      await completeGitHubLogin({
        env: { GITHUB_CLIENT_ID: "Iv1.test", AUTH_SECRET: SECRET },
        origin: ORIGIN,
        secure: false,
        code: "good-code",
        state,
        expectedState: state,
        oauthError: null,
        now: NOW,
        fetch: missing.fetch,
      }),
    );
    expect(missing.calls).toEqual([]);
    expect(missingResult.location).toContain("missing=GITHUB_CLIENT_SECRET");
    expect(missingResult.location).not.toContain("good-code");

    const mismatch = githubFetch();
    const mismatchResult = redirect(
      await completeGitHubLogin({
        env: READY,
        origin: ORIGIN,
        secure: true,
        code: "good-code",
        state,
        expectedState: createOAuthState(),
        oauthError: null,
        now: NOW,
        fetch: mismatch.fetch,
      }),
    );
    expect(mismatch.calls).toEqual([]);
    expect(mismatchResult.location).toContain("error=state");
    expect(new URL(mismatchResult.location).origin).toBe(ORIGIN);
  });

  it("signs a session for the profile GitHub returned and leaves the access token out", async () => {
    const state = createOAuthState();
    const { fetch, calls } = githubFetch();
    const result = redirect(
      await completeGitHubLogin({
        env: READY,
        origin: ORIGIN,
        secure: true,
        code: "good-code",
        state,
        expectedState: state,
        oauthError: null,
        now: NOW,
        fetch,
      }),
    );
    expect(calls).toEqual([GITHUB_TOKEN_URL, GITHUB_USER_URL]);
    expect(result.location).toBe("http://localhost:3000/u/mona-lisa");
    const session = result.cookies.find((item) => item.name === SESSION_COOKIE);
    const cleared = result.cookies.find((item) => item.name === STATE_COOKIE);
    if (!session || !cleared) throw new Error("missing cookies");
    expect(session.secure).toBe(true);
    expect(session.path).toBe("/");
    expect(session.maxAge).toBe(SESSION_TTL_MS / 1000);
    expect(cleared).toMatchObject({ value: "", maxAge: 0, path: "/login/github/callback" });
    expect(session.value).not.toContain(ACCESS_TOKEN);
    expect(JSON.stringify(result)).not.toContain(ACCESS_TOKEN);
    expect(JSON.stringify(result)).not.toContain("mona@example.com");
    expect(JSON.stringify(result)).not.toContain("super-secret-detail");
    expect(verifySession(session.value, SECRET, NOW)).toEqual({
      githubId: 8675309,
      login: "mona-lisa",
      name: "Mona Lisa",
      avatarUrl: "https://avatars.githubusercontent.com/u/8675309?v=4",
      exp: NOW + SESSION_TTL_MS,
    });
  });

  it("does not exchange a code when the visitor denies access", async () => {
    const { fetch, calls } = githubFetch();
    const result = redirect(
      await completeGitHubLogin({
        env: READY,
        origin: ORIGIN,
        secure: false,
        code: "good-code",
        state: createOAuthState(),
        expectedState: createOAuthState(),
        oauthError: "access_denied",
        now: NOW,
        fetch,
      }),
    );
    expect(calls).toEqual([]);
    expect(result.location).toContain("error=denied");
    expect(result.cookies.some((item) => item.name === SESSION_COOKIE)).toBe(false);
  });
});

describe("endSession", () => {
  it("clears the session cookie and returns to the login page", () => {
    const result = redirect(endSession({ origin: "https://commitcity.example", secure: true }));
    expect(result.location).toBe("https://commitcity.example/login");
    expect(result.cookies).toEqual([
      { name: SESSION_COOKIE, value: "", secure: true, path: "/", maxAge: 0 },
    ]);
  });
});
