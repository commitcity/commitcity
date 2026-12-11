import { isValidLogin } from "./fetchCityInput";

/** GitHub's OAuth authorization-code endpoints. The host is fixed; callers cannot point it elsewhere. */
export const GITHUB_AUTHORIZE_URL = "https://github.com/login/oauth/authorize";
export const GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token";
export const GITHUB_USER_URL = "https://api.github.com/user";

export interface GitHubIdentity {
  githubId: number;
  login: string;
  name: string | null;
  avatarUrl: string;
}

export type IdentityFailure = { ok: false; detail: string };
export type IdentityResult = { ok: true; identity: GitHubIdentity } | IdentityFailure;

/**
 * Builds the browser redirect. No `scope` is sent, so the grant is the public
 * profile only, and the client secret never appears in this URL.
 */
export function buildAuthorizeUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const url = new URL(GITHUB_AUTHORIZE_URL);
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("state", input.state);
  return url.toString();
}

export function oauthCallbackUrl(origin: string): string {
  return new URL("/login/github/callback", origin).toString();
}

/**
 * Exchanges an authorization code for a public profile.
 * The access token stays in this function: the returned identity has no token field.
 * A token whose scope is not empty is refused, so a `repo` grant is never used.
 */
export async function fetchGitHubIdentity(input: {
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
  fetch?: typeof fetch;
}): Promise<IdentityResult> {
  const call = input.fetch ?? fetch;
  let tokenResponse: Response;
  try {
    tokenResponse = await call(GITHUB_TOKEN_URL, {
      method: "POST",
      redirect: "error",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": "commitcity",
      },
      body: JSON.stringify({
        client_id: input.clientId,
        client_secret: input.clientSecret,
        code: input.code,
        redirect_uri: input.redirectUri,
      }),
    });
  } catch {
    return { ok: false, detail: "token request failed" };
  }

  const tokenBody = await readJson(tokenResponse);
  const accessToken = readAccessToken(tokenBody, tokenResponse.ok);
  if (!accessToken.ok) return accessToken;

  let userResponse: Response;
  try {
    userResponse = await call(GITHUB_USER_URL, {
      method: "GET",
      redirect: "error",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${accessToken.token}`,
        "User-Agent": "commitcity",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
  } catch {
    return { ok: false, detail: "profile request failed" };
  }
  if (!userResponse.ok) return { ok: false, detail: "profile rejected" };
  const userBody = await readJson(userResponse);
  const identity = readIdentity(userBody);
  if (!identity) return { ok: false, detail: "profile rejected" };
  return { ok: true, identity };
}

function readAccessToken(
  body: unknown,
  ok: boolean,
): { ok: true; token: string } | IdentityFailure {
  if (!body || typeof body !== "object") return { ok: false, detail: "token response is not JSON" };
  const record = body as Record<string, unknown>;
  if (typeof record.error === "string") return { ok: false, detail: "token rejected" };
  if (!ok) return { ok: false, detail: "token rejected" };
  const scope = record.scope;
  if (scope !== undefined && scope !== "") return { ok: false, detail: "token has a scope" };
  const token = record.access_token;
  if (typeof token !== "string" || !/^[A-Za-z0-9_]+$/.test(token) || token.length > 255) {
    return { ok: false, detail: "token rejected" };
  }
  return { ok: true, token };
}

function readIdentity(body: unknown): GitHubIdentity | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const { id, login } = record;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) return null;
  if (typeof login !== "string" || !isValidLogin(login)) return null;
  return {
    githubId: id,
    login,
    name: readName(record.name),
    avatarUrl: readAvatar(record.avatar_url),
  };
}

function readName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let cleaned = "";
  for (const char of value.trim()) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= 32 && code !== 127) cleaned += char;
  }
  cleaned = cleaned.trim().slice(0, 100);
  return cleaned === "" ? null : cleaned;
}

function readAvatar(value: unknown): string {
  if (typeof value !== "string") return "";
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

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}
