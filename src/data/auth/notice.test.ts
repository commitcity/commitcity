import { describe, expect, it } from "vitest";
import { loginNoticeFromQuery } from "./notice";

describe("loginNoticeFromQuery", () => {
  it("names each missing OAuth setting and drops anything else", () => {
    const notice = loginNoticeFromQuery(
      "missing-config",
      ["GITHUB_CLIENT_ID", "<script>alert(1)</script>", "GITHUB_CLIENT_SECRET"],
      undefined,
    );
    expect(notice).toBe("The server is missing GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET.");
    expect(notice).not.toContain("script");
    expect(notice).not.toContain("GITHUB_TOKEN");
  });

  it("names a too-short AUTH_SECRET without echoing an unknown variable", () => {
    expect(loginNoticeFromQuery("missing-config", undefined, "AUTH_SECRET")).toBe(
      "AUTH_SECRET must be at least 32 characters.",
    );
    expect(loginNoticeFromQuery("missing-config", "not-a-real-setting", undefined)).toBe(
      "The server is missing its GitHub sign-in settings.",
    );
  });

  it("explains a refused or broken GitHub redirect, and ignores unknown errors", () => {
    expect(loginNoticeFromQuery("denied", undefined, undefined)).toBe(
      "GitHub did not grant access.",
    );
    expect(loginNoticeFromQuery("state", undefined, undefined)).toContain("did not match");
    expect(loginNoticeFromQuery("code", undefined, undefined)).toContain("sign-in code");
    expect(loginNoticeFromQuery("github", undefined, undefined)).toContain("could not complete");
    expect(loginNoticeFromQuery("password", undefined, undefined)).toBeNull();
    expect(loginNoticeFromQuery(undefined, undefined, undefined)).toBeNull();
  });
});
