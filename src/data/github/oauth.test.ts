import { describe, expect, it } from "vitest";
import {
  GITHUB_AUTHORIZE_URL,
  GITHUB_TOKEN_URL,
  GITHUB_USER_URL,
  buildAuthorizeUrl,
  fetchGitHubIdentity,
} from "./oauth";

const ACCESS_TOKEN = "gho_test_access_token";
const CLIENT_SECRET = "test-client-secret";

interface Call {
  url: string;
  init: RequestInit | undefined;
}

function github(options: {
  scope?: string;
  tokenStatus?: number;
  userStatus?: number;
  user?: unknown;
}) {
  const calls: Call[] = [];
  const fakeFetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url === GITHUB_TOKEN_URL) {
      const body = JSON.parse(String(init?.body)) as { client_secret?: string };
      if (body.client_secret !== CLIENT_SECRET) {
        return Response.json({
          error: "incorrect_client_credentials",
          error_description: "super-secret-detail",
        });
      }
      if (options.tokenStatus && options.tokenStatus !== 200) {
        return Response.json({ error: "bad_verification_code" }, { status: options.tokenStatus });
      }
      return Response.json({
        access_token: ACCESS_TOKEN,
        token_type: "bearer",
        scope: options.scope ?? "",
      });
    }
    if (url === GITHUB_USER_URL) {
      const authorization = new Headers(init?.headers).get("authorization");
      if (authorization !== `Bearer ${ACCESS_TOKEN}`) {
        return Response.json({ message: "bad token" }, { status: 401 });
      }
      if (options.userStatus && options.userStatus !== 200) {
        return Response.json({ message: "nope" }, { status: options.userStatus });
      }
      return Response.json(
        options.user ?? {
          id: 8675309,
          login: "mona-lisa",
          name: "Mona Lisa",
          email: "mona@example.com",
          avatar_url: "https://avatars.githubusercontent.com/u/8675309?v=4",
          access_token: ACCESS_TOKEN,
        },
      );
    }
    throw new Error(`unexpected url ${url}`);
  }) as typeof globalThis.fetch;
  return { fetch: fakeFetch, calls };
}

describe("buildAuthorizeUrl", () => {
  it("targets GitHub and does not carry the client secret or a scope", () => {
    const url = new URL(
      buildAuthorizeUrl({
        clientId: "Iv1.test",
        redirectUri: "http://localhost:3000/login/github/callback",
        state: "abc",
      }),
    );
    expect(`${url.origin}${url.pathname}`).toBe(GITHUB_AUTHORIZE_URL);
    expect(url.searchParams.get("client_id")).toBe("Iv1.test");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/login/github/callback",
    );
    expect(url.searchParams.get("state")).toBe("abc");
    expect(url.searchParams.get("client_secret")).toBeNull();
    expect(url.searchParams.has("scope")).toBe(false);
    expect(url.searchParams.has("password")).toBe(false);
  });
});

describe("fetchGitHubIdentity", () => {
  it("posts the code to GitHub and returns only the public profile", async () => {
    const { fetch, calls } = github({});
    const result = await fetchGitHubIdentity({
      clientId: "Iv1.test",
      clientSecret: CLIENT_SECRET,
      code: "0123456789abcdef",
      redirectUri: "http://localhost:3000/login/github/callback",
      fetch,
    });
    expect(result).toEqual({
      ok: true,
      identity: {
        githubId: 8675309,
        login: "mona-lisa",
        name: "Mona Lisa",
        avatarUrl: "https://avatars.githubusercontent.com/u/8675309?v=4",
      },
    });
    expect(JSON.stringify(result)).not.toContain(ACCESS_TOKEN);
    expect(JSON.stringify(result)).not.toContain("mona@example.com");

    const tokenCall = calls[0];
    const userCall = calls[1];
    if (!tokenCall || !userCall) throw new Error("expected two GitHub calls");
    expect(tokenCall.url).toBe(GITHUB_TOKEN_URL);
    expect(tokenCall.init?.method).toBe("POST");
    expect(tokenCall.init?.redirect).toBe("error");
    expect(Object.keys(JSON.parse(String(tokenCall.init?.body)) as object).sort()).toEqual([
      "client_id",
      "client_secret",
      "code",
      "redirect_uri",
    ]);
    expect(new Headers(userCall.init?.headers).get("authorization")).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(JSON.stringify(userCall.init?.headers)).not.toContain(CLIENT_SECRET);
    expect(calls).toHaveLength(2);
  });

  it("does not read the profile when the token has a repo scope or the exchange fails", async () => {
    const scoped = github({ scope: "repo,user" });
    const scopedResult = await fetchGitHubIdentity({
      clientId: "Iv1.test",
      clientSecret: CLIENT_SECRET,
      code: "abc",
      redirectUri: "http://localhost:3000/cb",
      fetch: scoped.fetch,
    });
    expect(scopedResult).toEqual({ ok: false, detail: "token has a scope" });
    expect(scoped.calls.map((call) => call.url)).toEqual([GITHUB_TOKEN_URL]);

    const rejected = github({});
    const rejectedResult = await fetchGitHubIdentity({
      clientId: "Iv1.test",
      clientSecret: "wrong-secret",
      code: "abc",
      redirectUri: "http://localhost:3000/cb",
      fetch: rejected.fetch,
    });
    expect(rejectedResult.ok).toBe(false);
    if (!rejectedResult.ok) expect(rejectedResult.detail).toBe("token rejected");
    expect(JSON.stringify(rejectedResult)).not.toContain("super-secret-detail");
    expect(rejected.calls).toHaveLength(1);
  });

  it("rejects a profile that is not a GitHub login, and a failed profile request", async () => {
    const badLogin = github({ user: { id: 1, login: "not a login", name: null, avatar_url: "" } });
    const bad = await fetchGitHubIdentity({
      clientId: "Iv1.test",
      clientSecret: CLIENT_SECRET,
      code: "abc",
      redirectUri: "http://localhost:3000/cb",
      fetch: badLogin.fetch,
    });
    expect(bad).toEqual({ ok: false, detail: "profile rejected" });

    const down = github({ userStatus: 500 });
    const failed = await fetchGitHubIdentity({
      clientId: "Iv1.test",
      clientSecret: CLIENT_SECRET,
      code: "abc",
      redirectUri: "http://localhost:3000/cb",
      fetch: down.fetch,
    });
    expect(failed).toEqual({ ok: false, detail: "profile rejected" });
  });
});
