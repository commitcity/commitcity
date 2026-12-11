import { SESSION_SECRET_MIN } from "./session";

/** Env vars sign-in reads. None of them may be invented when they are absent. */
export const OAUTH_ENV_NAMES = ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "AUTH_SECRET"] as const;

export type OAuthEnvName = (typeof OAUTH_ENV_NAMES)[number];

export type Env = Record<string, string | undefined>;

export interface OAuthConfig {
  clientId: string;
  clientSecret: string;
  sessionSecret: string;
}

export interface ConfigProblem {
  variable: OAuthEnvName;
  reason: "missing" | "too-short";
}

export type ConfigResult =
  { ok: true; config: OAuthConfig } | { ok: false; problems: ConfigProblem[] };

/**
 * Reads the GitHub OAuth app credentials and the session key.
 * An empty value is missing. `AUTH_SECRET` shorter than 32 characters is too short.
 */
export function readOAuthConfig(env: Env): ConfigResult {
  const problems: ConfigProblem[] = [];
  const clientId = credential(env.GITHUB_CLIENT_ID);
  const clientSecret = credential(env.GITHUB_CLIENT_SECRET);
  const session = sessionSecret(env.AUTH_SECRET);
  if (!clientId) problems.push({ variable: "GITHUB_CLIENT_ID", reason: "missing" });
  if (!clientSecret) problems.push({ variable: "GITHUB_CLIENT_SECRET", reason: "missing" });
  if (session.reason) problems.push({ variable: "AUTH_SECRET", reason: session.reason });
  if (problems.length > 0 || !clientId || !clientSecret || !session.value) {
    return { ok: false, problems };
  }
  return {
    ok: true,
    config: { clientId, clientSecret, sessionSecret: session.value },
  };
}

/** The key that verifies an existing cookie. Missing and too-short both yield `null`. */
export function readSessionSecret(env: Env): string | null {
  const session = sessionSecret(env.AUTH_SECRET);
  return session.value;
}

function credential(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  if (trimmed === "" || /[\r\n]/.test(trimmed)) return null;
  return trimmed;
}

function sessionSecret(value: string | undefined): {
  value: string | null;
  reason: ConfigProblem["reason"] | null;
} {
  const trimmed = credential(value);
  if (!trimmed) return { value: null, reason: "missing" };
  if (trimmed.length < SESSION_SECRET_MIN) return { value: null, reason: "too-short" };
  return { value: trimmed, reason: null };
}
