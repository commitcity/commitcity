import { describe, expect, it } from "vitest";
import { readOAuthConfig, readSessionSecret } from "./config";

const SECRET = "a".repeat(32);

describe("readOAuthConfig", () => {
  it("names every missing variable and does not fill one in", () => {
    const result = readOAuthConfig({});
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problems).toEqual([
      { variable: "GITHUB_CLIENT_ID", reason: "missing" },
      { variable: "GITHUB_CLIENT_SECRET", reason: "missing" },
      { variable: "AUTH_SECRET", reason: "missing" },
    ]);
  });

  it("treats whitespace as missing and a short AUTH_SECRET as too short", () => {
    const missingSecret = readOAuthConfig({
      GITHUB_CLIENT_ID: "Iv1.test",
      GITHUB_CLIENT_SECRET: "   ",
      AUTH_SECRET: SECRET,
    });
    expect(missingSecret.ok).toBe(false);
    if (!missingSecret.ok) {
      expect(missingSecret.problems).toEqual([
        { variable: "GITHUB_CLIENT_SECRET", reason: "missing" },
      ]);
    }

    const short = readOAuthConfig({
      GITHUB_CLIENT_ID: "Iv1.test",
      GITHUB_CLIENT_SECRET: "oauth-secret",
      AUTH_SECRET: "short",
    });
    expect(short.ok).toBe(false);
    if (!short.ok) {
      expect(short.problems).toEqual([{ variable: "AUTH_SECRET", reason: "too-short" }]);
    }
    expect(readSessionSecret({ AUTH_SECRET: "short" })).toBeNull();
    expect(readSessionSecret({})).toBeNull();
  });

  it("returns the trimmed values when all three are present", () => {
    const result = readOAuthConfig({
      GITHUB_CLIENT_ID: " Iv1.test ",
      GITHUB_CLIENT_SECRET: "oauth-secret",
      AUTH_SECRET: ` ${SECRET} `,
    });
    expect(result).toEqual({
      ok: true,
      config: { clientId: "Iv1.test", clientSecret: "oauth-secret", sessionSecret: SECRET },
    });
    expect(readSessionSecret({ AUTH_SECRET: ` ${SECRET} ` })).toBe(SECRET);
  });
});
