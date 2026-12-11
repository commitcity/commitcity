import Link from "next/link";
import { Book } from "@/ui/home/Book";

/** The visitor's GitHub login, and nothing else from the session cookie. */
export interface LoginAccount {
  login: string;
  name: string | null;
}

/**
 * The only sign-in screen. One form posts to GitHub OAuth. There is no
 * password field and no other provider.
 */
export function LoginScreen({
  notice,
  account,
}: {
  notice: string | null;
  account: LoginAccount | null;
}) {
  return (
    <Book
      startOpen
      title="CommitCity"
      subtitle="Sign in"
      leftLabel="About"
      rightLabel="Sign in"
      left={
        <>
          <h1>Sign in</h1>
          <p className="home-tagline">Your code. Your city.</p>
          <ul className="home-rules">
            <li>GitHub is the only sign-in.</li>
            <li>There is no password on this site.</li>
            <li>We keep your login, not an access token.</li>
          </ul>
          <p className="home-footer">
            <Link href="/" data-cuelume-navigate>
              Back to the city gate
            </Link>
          </p>
        </>
      }
      right={account ? <SignedIn account={account} /> : <SignedOut notice={notice} />}
    />
  );
}

function SignedOut({ notice }: { notice: string | null }) {
  return (
    <>
      <h2>Sign in with GitHub</h2>
      <p>Use the GitHub account that owns the repositories.</p>
      {notice && (
        <p className="login-error" role="alert">
          {notice}
        </p>
      )}
      <form action="/login/github" method="post" className="login-actions">
        <button type="submit" className="ui-button ui-button--gold" data-cuelume-tap>
          Sign in with GitHub
        </button>
      </form>
    </>
  );
}

function SignedIn({ account }: { account: LoginAccount }) {
  return (
    <>
      <h2>Signed in</h2>
      <p>
        You are signed in as {account.name ? `${account.name} (${account.login})` : account.login}.
      </p>
      <p>
        <Link href={`/u/${encodeURIComponent(account.login)}`} data-cuelume-navigate>
          Open your city
        </Link>
      </p>
      <form action="/logout" method="post" className="login-actions">
        <button type="submit" className="ui-button" data-cuelume-tap>
          Sign out
        </button>
      </form>
    </>
  );
}
