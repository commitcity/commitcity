import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LoginScreen, type LoginAccount } from "./LoginScreen";

function page(notice: string | null, account: LoginAccount | null): string {
  return renderToStaticMarkup(createElement(LoginScreen, { notice, account }) as ReactElement);
}

describe("LoginScreen", () => {
  it("offers GitHub and no password field or other provider", () => {
    const markup = page(null, null);
    expect(markup).toContain("Sign in with GitHub");
    expect(markup).toContain('action="/login/github"');
    expect(markup).toContain('method="post"');
    expect(markup.match(/<form /g)).toHaveLength(1);
    expect(markup).not.toMatch(/<input\b/);
    expect(markup).not.toMatch(/type="password"/);
    for (const provider of ["google", "gitlab", "bitbucket", "discord", "apple", "facebook"]) {
      expect(markup.toLowerCase()).not.toContain(provider);
    }
  });

  it("shows a config notice without turning it into a second provider", () => {
    const markup = page(
      "The server is missing GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and AUTH_SECRET.",
      null,
    );
    expect(markup).toContain("GITHUB_CLIENT_SECRET");
    expect(markup).toContain('role="alert"');
    expect(markup.match(/<form /g)).toHaveLength(1);
  });

  it("shows the signed-in login and a sign-out form, not another sign-in", () => {
    const markup = page(null, { login: "mona-lisa", name: "Mona Lisa" });
    expect(markup).toContain("Mona Lisa (mona-lisa)");
    expect(markup).toContain('href="/u/mona-lisa"');
    expect(markup).toContain('action="/logout"');
    expect(markup).not.toContain("/login/github");
    expect(markup).not.toMatch(/<input\b/);
  });
});
