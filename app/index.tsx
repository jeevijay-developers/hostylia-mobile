import type { Session } from "@supabase/supabase-js";
import { type Href, Redirect } from "expo-router";
import { useEffect, useState } from "react";

import { useAppLock } from "@/features/auth/biometric";
import { authRoutes, runPostLoginPipeline } from "@/features/auth/post-login";
import { ShellError, ShellLoading } from "@/features/shell/RoleShellGate";
import { useReleaseSplash } from "@/lib/splash";
import { supabase } from "@/lib/supabase";

const STARTUP_TIMEOUT_MS = 12000;

/**
 * Launch gate: session → (biometric unlock, if enabled) → post-login pipeline
 * (link → activate invites → workspace → permissions) → role group.
 */
export default function IndexScreen() {
  const lock = useAppLock();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [href, setHref] = useState<Href | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let mounted = true;
    void supabase.auth.getSession().then(
      ({ data, error }) => {
        if (!mounted) return;
        if (error) setFailed(true);
        else setSession(data.session);
      },
      () => {
        if (mounted) setFailed(true);
      },
    );
    return () => {
      mounted = false;
    };
  }, [attempt]);

  const userId = session?.user.id ?? null;

  const ready = session === null || href !== null || failed || lock === "locked";
  useReleaseSplash(ready);

  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setFailed(true), STARTUP_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [ready, attempt]);

  useEffect(() => {
    if (!userId || lock !== "unlocked") return;
    let mounted = true;
    runPostLoginPipeline({ force: attempt > 0 })
      .then((result) => {
        if (mounted) setHref(result.href);
      })
      .catch(() => {
        if (mounted) setFailed(true);
      });
    return () => {
      mounted = false;
    };
  }, [userId, lock, attempt]);

  if (session === null) return <Redirect href={authRoutes.login} />;
  if (href) return <Redirect href={href} />;

  if (failed) {
    return (
      <ShellError
        onRetry={() => {
          setSession(undefined);
          setFailed(false);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }

  return <ShellLoading />;
}
