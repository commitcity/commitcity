import { createHmac, timingSafeEqual } from "node:crypto";
import { isValidLogin } from "@/data/github/fetchCityInput";

/** HMAC key length. Shorter values are refused, never padded. */
export const SESSION_SECRET_MIN = 32;

/** How long a sign-in lasts. The cookie max-age and the signed `exp` use the same span. */
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const SESSION_COOKIE = "commitcity_session";

/**
 * What a signed-in browser is allowed to carry. The GitHub access token is
 * not one of these fields: it is used once, during the code exchange, and dropped.
 */
export interface SessionClaims {
  githubId: number;
  login: string;
  name: string | null;
  avatarUrl: string;
  /** Unix milliseconds. The session is valid only while `now` is strictly below this. */
  exp: number;
}

interface Envelope {
  v: 1;
  githubId: number;
  login: string;
  name: string | null;
  avatarUrl: string;
  exp: number;
}

/** Signs `claims` with HMAC-SHA256. The payload is readable; the signature is what we trust. */
export function signSession(claims: SessionClaims, secret: string): string {
  if (secret.length < SESSION_SECRET_MIN) {
    throw new Error("session secret is too short");
  }
  const envelope = normalize(claims);
  if (!envelope) throw new Error("session claims are not valid");
  const body = Buffer.from(JSON.stringify(envelope), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

/**
 * Verifies a cookie against the request clock. Pages call this instead of
 * `Date.now()`: React's purity rule forbids reading the clock during render,
 * and the check still has to expire the session.
 */
export function verifyRequestSession(
  token: string | undefined,
  secret: string,
): SessionClaims | null {
  return verifySession(token, secret, Date.now());
}

/** Returns the claims, or `null` when the cookie is missing, expired, altered, or signed with another secret. */
export function verifySession(
  token: string | undefined,
  secret: string,
  now: number,
): SessionClaims | null {
  if (!token || secret.length < SESSION_SECRET_MIN || !Number.isFinite(now)) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || token.indexOf(".", dot + 1) !== -1) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!signatureMatches(body, sig, secret)) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as unknown;
  } catch {
    return null;
  }
  const envelope = readEnvelope(parsed);
  if (!envelope || envelope.exp <= now) return null;
  return {
    githubId: envelope.githubId,
    login: envelope.login,
    name: envelope.name,
    avatarUrl: envelope.avatarUrl,
    exp: envelope.exp,
  };
}

function signatureMatches(body: string, sig: string, secret: string): boolean {
  const expected = createHmac("sha256", secret).update(body).digest();
  const actual = Buffer.from(sig, "base64url");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

function normalize(claims: SessionClaims): Envelope | null {
  if (!Number.isSafeInteger(claims.githubId) || claims.githubId <= 0) return null;
  if (!isValidLogin(claims.login)) return null;
  if (!Number.isSafeInteger(claims.exp) || claims.exp <= 0) return null;
  const name = cleanName(claims.name);
  const avatarUrl = cleanAvatar(claims.avatarUrl);
  if (claims.avatarUrl !== "" && avatarUrl === "") return null;
  return {
    v: 1,
    githubId: claims.githubId,
    login: claims.login,
    name,
    avatarUrl,
    exp: claims.exp,
  };
}

function readEnvelope(value: unknown): Envelope | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.v !== 1) return null;
  const keys = Object.keys(record);
  const allowed = ["v", "githubId", "login", "name", "avatarUrl", "exp"];
  if (keys.length !== allowed.length || allowed.some((key) => !keys.includes(key))) return null;
  if (typeof record.githubId !== "number" || typeof record.login !== "string") return null;
  if (typeof record.exp !== "number") return null;
  if (record.name !== null && typeof record.name !== "string") return null;
  if (typeof record.avatarUrl !== "string") return null;
  return normalize({
    githubId: record.githubId,
    login: record.login,
    name: record.name,
    avatarUrl: record.avatarUrl,
    exp: record.exp,
  });
}

function cleanName(value: string | null): string | null {
  if (value === null) return null;
  const cleaned = stripControls(value).trim().slice(0, 100);
  return cleaned === "" ? null : cleaned;
}

function stripControls(value: string): string {
  let out = "";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= 32 && code !== 127) out += char;
  }
  return out;
}

/** Avatars are GitHub's own image host. Anything else is dropped rather than stored. */
export function cleanAvatar(value: string): string {
  if (value.length === 0 || value.length > 300) return "";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "";
  }
  if (url.protocol !== "https:" || url.hostname !== "avatars.githubusercontent.com") return "";
  if (url.username !== "" || url.password !== "") return "";
  return url.href;
}
