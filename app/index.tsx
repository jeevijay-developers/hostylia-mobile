import type { Session } from "@supabase/supabase-js";
import { type Href, Redirect } from "expo-router";
import { useEffect, useState } from "react";

import { useAppLock } from "@/features/auth/biometric";
import { authRoutes, runPostLoginPipeline } from "@/features/auth/post-login";
import { ShellError, ShellLoading } from "@/features/shell/RoleShellGate";
import { useReleaseSplash } from "@/lib/splash";
import { supabase } from "@/lib/supabase";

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
    void supabase.auth.getSession().then(({ data }) => {
      if (mounted) setSession(data.session);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const userId = session?.user.id ?? null;

  // The splash stays up while the session and workspace resolve; it lifts for
  // the outcome (login, role shell, error) or for the biometric lock screen.
  useReleaseSplash(session === null || href !== null || failed || lock === "locked");

  useEffect(() => {
    if (!userId || lock !== "unlocked") return;
    let mounted = true;
    setFailed(false);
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

  // Retry flips `failed` off, so the loading screen shows while it re-resolves.
  if (failed) return <ShellError onRetry={() => setAttempt((n) => n + 1)} />;

  return <ShellLoading />;
}
