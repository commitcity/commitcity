import { OAUTH_ENV_NAMES, type ConfigProblem, type OAuthEnvName } from "./config";

const NAMES = new Set<string>(OAUTH_ENV_NAMES);

/** Sentence for a list of config problems the server already checked. */
export function loginNoticeFromProblems(problems: ConfigProblem[]): string {
  return describe(problems);
}

/**
 * Sentence for `/login`'s query string. Names that are not OAuth settings are
 * dropped, so a crafted parameter is not written onto the page.
 */
export function loginNoticeFromQuery(
  error: string | undefined,
  missing: string | string[] | undefined,
  short: string | undefined,
): string | null {
  if (error === "missing-config") return describe(problemsFromQuery(missing, short));
  if (error === "denied") return "GitHub did not grant access.";
  if (error === "state") return "That sign-in attempt did not match this browser. Try again.";
  if (error === "code") return "GitHub did not return a sign-in code.";
  if (error === "github") return "GitHub could not complete sign-in. Try again.";
  return null;
}

function problemsFromQuery(
  missing: string | string[] | undefined,
  short: string | undefined,
): ConfigProblem[] {
  const problems: ConfigProblem[] = [];
  const values = missing === undefined ? [] : Array.isArray(missing) ? missing : [missing];
  for (const name of values) {
    if (isEnvName(name)) problems.push({ variable: name, reason: "missing" });
  }
  if (short === "AUTH_SECRET") problems.push({ variable: "AUTH_SECRET", reason: "too-short" });
  return problems;
}

function describe(problems: ConfigProblem[]): string {
  const missing = problems
    .filter((problem) => problem.reason === "missing")
    .map((problem) => problem.variable);
  const short = problems.some((problem) => problem.reason === "too-short");
  const parts: string[] = [];
  if (missing.length === 1) parts.push(`The server is missing ${missing[0]}.`);
  else if (missing.length > 1) parts.push(`The server is missing ${join(missing)}.`);
  if (short) parts.push("AUTH_SECRET must be at least 32 characters.");
  if (parts.length === 0) return "The server is missing its GitHub sign-in settings.";
  return parts.join(" ");
}

function join(names: readonly string[]): string {
  const last = names[names.length - 1];
  const first = names[0];
  if (first === undefined || last === undefined) return "";
  if (names.length === 2) return `${first} and ${last}`;
  return `${names.slice(0, -1).join(", ")}, and ${last}`;
}

function isEnvName(value: string): value is OAuthEnvName {
  return NAMES.has(value);
}
