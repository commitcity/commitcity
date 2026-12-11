import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { readSessionSecret } from "@/data/auth/config";
import { loginNoticeFromQuery } from "@/data/auth/notice";
import { SESSION_COOKIE, verifyRequestSession } from "@/data/auth/session";
import { BackdropCity } from "@/ui/home/BackdropCity";
import { LoginScreen } from "@/ui/auth/LoginScreen";
import { SoundToggle } from "@/ui/sound/SoundToggle";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const metadata: Metadata = {
  title: "Sign in · CommitCity",
  description: "Sign in to CommitCity with GitHub.",
};

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="ui home">
      <BackdropCity />
      <SoundToggle className="home-sound" />
      <Suspense fallback={<LoginScreen notice={null} account={null} />}>
        <LoginGate searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function LoginGate({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const notice = loginNoticeFromQuery(first(params.error), params.missing, first(params.short));
  const secret = readSessionSecret(process.env);
  const token = secret ? (await cookies()).get(SESSION_COOKIE)?.value : undefined;
  const session = secret ? verifyRequestSession(token, secret) : null;
  return (
    <LoginScreen
      notice={notice}
      account={session ? { login: session.login, name: session.name } : null}
    />
  );
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
