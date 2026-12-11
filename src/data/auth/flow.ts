import { randomBytes, timingSafeEqual } from "node:crypto";
import { buildAuthorizeUrl, fetchGitHubIdentity, oauthCallbackUrl } from "@/data/github/oauth";
import { type ConfigProblem, type Env, readOAuthConfig } from "./config";
import { SESSION_COOKIE, SESSION_TTL_MS, type SessionClaims, signSession } from "./session";

export const STATE_COOKIE = "commitcity_oauth_state";

/** Ten minutes to finish the GitHub redirect. */
export const STATE_MAX_AGE = 10 * 60;

export const SESSION_MAX_AGE = SESSION_TTL_MS / 1000;

export interface AuthCookie {
  name: string;
  value: string;
  secure: boolean;
  path: string;
  maxAge: number;
}

export type AuthResponse =
  | { kind: "redirect"; status: 303; location: string; cookies: AuthCookie[] }
  | { kind: "bad-origin" };

/** 32 bytes, base64url, unguessable OAuth `state`. */
export function createOAuthState(): string {
  return randomBytes(32).toString("base64url");
}

/** Accepts an http(s) origin and returns it without userinfo or a path. */
export function siteOrigin(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username !== "" || url.password !== "") return null;
  return url.origin;
}

/** Starts GitHub sign-in, or stops and names every missing setting. Does not call GitHub itself. */
export function beginGitHubLogin(input: {
  env: Env;
  origin: string;
  secure: boolean;
}): AuthResponse {
  const origin = siteOrigin(input.origin);
  if (!origin) return { kind: "bad-origin" };
  const config = readOAuthConfig(input.env);
  if (!config.ok) return missingConfig(origin, config.problems);
  const state = createOAuthState();
  return {
    kind: "redirect",
    status: 303,
    location: buildAuthorizeUrl({
      clientId: config.config.clientId,
      redirectUri: oauthCallbackUrl(origin),
      state,
    }),
    cookies: [cookie(STATE_COOKIE, state, input.secure, "/login/github/callback", STATE_MAX_AGE)],
  };
}

/**
 * Finishes the GitHub redirect. The code is exchanged only after the state
 * cookie matches. The access token is not written onto the redirect or the session cookie.
 */
export async function completeGitHubLogin(input: {
  env: Env;
  origin: string;
  secure: boolean;
  code: string | null;
  state: string | null;
  expectedState: string | null;
  oauthError: string | null;
  now: number;
  fetch?: typeof fetch;
}): Promise<AuthResponse> {
  const origin = siteOrigin(input.origin);
  if (!origin) return { kind: "bad-origin" };
  const config = readOAuthConfig(input.env);
  if (!config.ok) return missingConfig(origin, config.problems, input.secure);
  if (input.oauthError === "access_denied") return failure(origin, "denied", input.secure);
  if (input.oauthError) return failure(origin, "github", input.secure);
  if (!statesMatch(input.expectedState, input.state)) return failure(origin, "state", input.secure);
  if (!input.code || !/^[A-Za-z0-9._-]{1,200}$/.test(input.code)) {
    return failure(origin, "code", input.secure);
  }
  if (!Number.isSafeInteger(input.now) || input.now <= 0)
    return failure(origin, "github", input.secure);

  const profile = await fetchGitHubIdentity({
    clientId: config.config.clientId,
    clientSecret: config.config.clientSecret,
    code: input.code,
    redirectUri: oauthCallbackUrl(origin),
    fetch: input.fetch,
  });
  if (!profile.ok) return failure(origin, "github", input.secure);

  const claims: SessionClaims = {
    githubId: profile.identity.githubId,
    login: profile.identity.login,
    name: profile.identity.name,
    avatarUrl: profile.identity.avatarUrl,
    exp: input.now + SESSION_TTL_MS,
  };
  return {
    kind: "redirect",
    status: 303,
    location: new URL(`/u/${encodeURIComponent(claims.login)}`, origin).toString(),
    cookies: [
      cookie(
        SESSION_COOKIE,
        signSession(claims, config.config.sessionSecret),
        input.secure,
        "/",
        SESSION_MAX_AGE,
      ),
      clearCookie(STATE_COOKIE, "/login/github/callback", input.secure),
    ],
  };
}

export function endSession(input: { origin: string; secure: boolean }): AuthResponse {
  const origin = siteOrigin(input.origin);
  if (!origin) return { kind: "bad-origin" };
  return {
    kind: "redirect",
    status: 303,
    location: new URL("/login", origin).toString(),
    cookies: [clearCookie(SESSION_COOKIE, "/", input.secure)],
  };
}

function missingConfig(origin: string, problems: ConfigProblem[], secure?: boolean): AuthResponse {
  const url = new URL("/login", origin);
  url.searchParams.set("error", "missing-config");
  for (const problem of problems) {
    if (problem.reason === "missing") url.searchParams.append("missing", problem.variable);
    if (problem.reason === "too-short") url.searchParams.set("short", problem.variable);
  }
  return {
    kind: "redirect",
    status: 303,
    location: url.toString(),
    cookies:
      secure === undefined ? [] : [clearCookie(STATE_COOKIE, "/login/github/callback", secure)],
  };
}

function failure(
  origin: string,
  error: "denied" | "state" | "code" | "github",
  secure: boolean,
): AuthResponse {
  const url = new URL("/login", origin);
  url.searchParams.set("error", error);
  return {
    kind: "redirect",
    status: 303,
    location: url.toString(),
    cookies: [clearCookie(STATE_COOKIE, "/login/github/callback", secure)],
  };
}

function cookie(
  name: string,
  value: string,
  secure: boolean,
  path: string,
  maxAge: number,
): AuthCookie {
  return { name, value, secure, path, maxAge };
}

function clearCookie(name: string, path: string, secure: boolean): AuthCookie {
  return cookie(name, "", secure, path, 0);
}

function statesMatch(expected: string | null, given: string | null): boolean {
  if (!expected || !given) return false;
  if (!/^[A-Za-z0-9_-]{43}$/.test(expected) || !/^[A-Za-z0-9_-]{43}$/.test(given)) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(given));
}
