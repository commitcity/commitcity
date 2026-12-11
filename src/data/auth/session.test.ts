import { describe, expect, it } from "vitest";
import {
  cleanAvatar,
  SESSION_TTL_MS,
  signSession,
  verifyRequestSession,
  verifySession,
  type SessionClaims,
} from "./session";

const SECRET = "test-session-secret-at-least-32-chars";
const NOW = Date.parse("2026-12-11T12:00:00.000Z");

function claims(extra: Partial<SessionClaims> = {}): SessionClaims {
  return {
    githubId: 8675309,
    login: "mona-lisa",
    name: "Mona Lisa",
    avatarUrl: "https://avatars.githubusercontent.com/u/8675309?v=4",
    exp: NOW + SESSION_TTL_MS,
    ...extra,
  };
}

describe("signSession / verifySession", () => {
  it("round-trips the identity and nothing else", () => {
    const token = signSession(claims(), SECRET);
    const body = token.split(".")[0];
    if (!body) throw new Error("token has no body");
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    expect(Object.keys(payload).sort()).toEqual([
      "avatarUrl",
      "exp",
      "githubId",
      "login",
      "name",
      "v",
    ]);
    expect(JSON.stringify(payload)).not.toContain("access_token");
    expect(JSON.stringify(payload)).not.toContain("password");
    expect(JSON.stringify(payload)).not.toContain("gho_");

    const session = verifySession(token, SECRET, NOW);
    expect(session).toEqual(claims());
  });

  it("rejects a tampered body, a tampered signature, and the wrong secret", () => {
    const token = signSession(claims(), SECRET);
    const dot = token.indexOf(".");
    const body = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const flipped = (body[0] === "A" ? "B" : "A") + body.slice(1);
    expect(verifySession(`${flipped}.${sig}`, SECRET, NOW)).toBeNull();
    expect(verifySession(`${body}.${sig.slice(1)}A`, SECRET, NOW)).toBeNull();
    expect(verifySession(token, `${SECRET}-other`, NOW)).toBeNull();
    expect(verifySession(undefined, SECRET, NOW)).toBeNull();
    expect(verifySession("", SECRET, NOW)).toBeNull();
  });

  it("rejects a cookie that is expired or signed with a short secret", () => {
    const token = signSession(claims(), SECRET);
    expect(verifySession(token, SECRET, NOW + SESSION_TTL_MS - 1)?.login).toBe("mona-lisa");
    expect(verifySession(token, SECRET, NOW + SESSION_TTL_MS)).toBeNull();
    expect(() => signSession(claims(), "too-short")).toThrow(/too short/);
    expect(verifySession(token, "too-short", NOW)).toBeNull();
  });

  it("reads the clock when a page checks the cookie", () => {
    const fresh = signSession(claims({ exp: Date.now() + 60_000 }), SECRET);
    const expired = signSession(claims({ exp: Date.now() - 1 }), SECRET);
    expect(verifyRequestSession(fresh, SECRET)?.login).toBe("mona-lisa");
    expect(verifyRequestSession(expired, SECRET)).toBeNull();
    expect(verifyRequestSession(fresh, "wrong-secret-but-still-32-characters")).toBeNull();
  });

  it("drops an avatar that is not hosted by GitHub", () => {
    expect(cleanAvatar("https://avatars.githubusercontent.com/u/1")).toBe(
      "https://avatars.githubusercontent.com/u/1",
    );
    expect(cleanAvatar("https://avatars.githubusercontent.com.evil.test/u/1")).toBe("");
    expect(cleanAvatar("https://evil.test/avatars.githubusercontent.com")).toBe("");
    expect(cleanAvatar("javascript:alert(1)")).toBe("");
    expect(() => signSession(claims({ avatarUrl: "https://evil.test/a.png" }), SECRET)).toThrow(
      /not valid/,
    );
  });
});
