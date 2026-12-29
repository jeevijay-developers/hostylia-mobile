/**
 * Login (Liquid Glass, light + dark).
 *
 * Lockup, title, then one frosted card with two sign-in methods,
 * switched by the link under the button (as on web, a mobile number signs in
 * by OTP and a password goes with an email address):
 * - mobile (default): "+91" field → Send OTP (→ /otp)
 * - email: email + password with the eye toggle, Forgot password? → Sign in
 * Below both: "or" and Continue with Google (`signInWithGoogle`), same consent.
 * Above the button: the Terms / Privacy consent checkbox (required: tapping
 * the button without it says so, instead of a dead button). Below the card: ask your warden. All auth logic is unchanged: zod schemas from
 * src/schemas/auth.ts, B6 `requestPhoneOtp`, `signInWithPassword` →
 * `markFreshSignIn` → `runPostLoginPipeline`, the neutral reset-password
 * notice and the dev OTP stub.
 */
import { useRouter, type Href } from "expo-router";
import { ArrowRight } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, type TextInput, View } from "react-native";

import {
  AuthBrandHeader,
  AuthCard,
  AuthScaffold,
  AskWardenNote,
} from "@/components/auth/AuthChrome";
import { PasswordField, PhoneField } from "@/components/auth/AuthFields";
import { GoogleSignInButton, OrDivider } from "@/components/auth/GoogleSignInButton";
import { TermsConsent } from "@/components/LegalLinks";
import { Banner, GlassLink, GlassTextField, GlowButton } from "@/design";
import {
  googleSignInErrorKey,
  otpSendErrorKey,
  passwordSignInErrorKey,
  postLoginErrorKey,
  reportAuthError,
  resetPasswordErrorKey,
} from "@/features/auth/auth-errors";
import { markFreshSignIn } from "@/features/auth/biometric";
import { signInWithGoogle } from "@/features/auth/google-sign-in";
import { requestPhoneOtp } from "@/features/auth/phone-otp";
import { authRoutes, runPostLoginPipeline } from "@/features/auth/post-login";
import { useKeyboardFieldScroll } from "@/hooks/use-keyboard-field-scroll";
import { DEV_OTP_STUB_ENABLED } from "@/lib/dev-otp";
import { supabase } from "@/lib/supabase";
import { RESET_PASSWORD_REDIRECT_URL } from "@/lib/web-app";
import {
  emailLoginSchema,
  firstIssueKey,
  forgotPasswordSchema,
  phoneLoginSchema,
  sanitizePhoneKeystroke,
} from "@/schemas/auth";

type Mode = "phone" | "email";

/** GoTrue allows one recovery email per address every 60 s (`over_email_send_rate_limit`). */
const RESET_RESEND_COOLDOWN_S = 60;

export default function LoginScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const kb = useKeyboardFieldScroll();
  const phoneFieldRef = useRef<View>(null);
  const emailFieldRef = useRef<View>(null);
  const passwordFieldRef = useRef<View>(null);
  const passwordInputRef = useRef<TextInput>(null);

  const [mode, setMode] = useState<Mode>("phone");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Which button shows the spinner while `busy`. */
  const [isGooglePending, setIsGooglePending] = useState(false);
  const [hasAgreed, setHasAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetCooldown, setResetCooldown] = useState(0);
  // `busy` is React state, so two taps inside one frame both see `false`: the ref
  // is the synchronous in-flight lock that stops duplicate auth requests.
  const inFlight = useRef(false);

  useEffect(() => {
    if (resetCooldown <= 0) return;
    const id = setTimeout(() => setResetCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [resetCooldown]);

  const envMissing =
    !process.env.EXPO_PUBLIC_SUPABASE_URL || !process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  function clearMessages() {
    if (error) setError(null);
    if (notice) setNotice(null);
  }

  function switchMode() {
    setMode((m) => (m === "phone" ? "email" : "phone"));
    setError(null);
    setNotice(null);
  }

  function goToOtp(e164: string) {
    router.push({ pathname: authRoutes.otp, params: { phone: e164 } } as Href);
  }

  async function onSendOtp() {
    const parsed = phoneLoginSchema.safeParse({ phone });
    if (!parsed.success) {
      setError(t(firstIssueKey(parsed.error)));
      return;
    }
    if (!hasAgreed) {
      setError(t("auth.consentRequired"));
      return;
    }
    const e164 = parsed.data.phone;
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      // Dev builds only: SMS is skipped and the OTP screen accepts the stub code.
      if (DEV_OTP_STUB_ENABLED) {
        goToOtp(e164);
        return;
      }
      await requestPhoneOtp(e164);
      goToOtp(e164);
    } catch (e) {
      setError(t(otpSendErrorKey(e)));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function onEmailSignIn() {
    const parsed = emailLoginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(t(firstIssueKey(parsed.error)));
      return;
    }
    if (!hasAgreed) {
      setError(t("auth.consentRequired"));
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    let navigated = false;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      // The password is sent exactly as typed (never trimmed); the email is
      // trimmed by the schema and GoTrue matches it case-insensitively.
      const { error: signInErr } = await supabase.auth.signInWithPassword(parsed.data);
      if (signInErr) {
        setError(t(passwordSignInErrorKey(signInErr)));
        return;
      }
      markFreshSignIn();
      const result = await runPostLoginPipeline({ force: true });
      navigated = true;
      router.replace(result.href);
    } catch (e) {
      // Raw PostgREST / JWT / network text never reaches the banner (QA UX-1).
      reportAuthError(e, "auth.passwordSignIn");
      setError(t(postLoginErrorKey(e)));
    } finally {
      inFlight.current = false;
      // After a successful replace the screen is animating out: NO state update
      // here. Re-rendering the outgoing screen (busy -> false flips every
      // field's disabled styling) mutates views react-native-screens is holding
      // for the exit transition, and Fabric throws "addViewAt: failed to insert
      // view ... already has a parent", which closes a release build (QA 03).
      // The button simply stays in its loading state until the screen unmounts.
      if (!navigated) setBusy(false);
    }
  }

  async function onGoogleSignIn() {
    if (!hasAgreed) {
      setError(t("auth.consentRequired"));
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    let navigated = false;
    let isSignedIn = false;
    setBusy(true);
    setIsGooglePending(true);
    setError(null);
    setNotice(null);
    try {
      if ((await signInWithGoogle()) === "cancelled") return;
      isSignedIn = true;
      markFreshSignIn();
      const result = await runPostLoginPipeline({ force: true });
      navigated = true;
      router.replace(result.href);
    } catch (e) {
      reportAuthError(e, "auth.googleSignIn");
      setError(t(isSignedIn ? postLoginErrorKey(e) : googleSignInErrorKey(e)));
    } finally {
      inFlight.current = false;
      // No state update after a successful replace: see onEmailSignIn.
      if (!navigated) {
        setBusy(false);
        setIsGooglePending(false);
      }
    }
  }

  async function onForgotPassword() {
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(t(email.trim() ? firstIssueKey(parsed.error) : "auth.enterEmailFirst"));
      return;
    }
    if (inFlight.current || resetCooldown > 0) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
        redirectTo: RESET_PASSWORD_REDIRECT_URL,
      });
      if (resetErr) {
        // GoTrue answers 200 for an unknown address, so an error is a real
        // failure (rate limit, email provider, network): never claim it was sent.
        reportAuthError(resetErr, "auth.resetPassword");
        setError(t(resetPasswordErrorKey(resetErr)));
        return;
      }
      // Neutral copy: the screen never reveals whether an account exists.
      setNotice(t("auth.forgotPasswordNeutral"));
      setResetCooldown(RESET_RESEND_COOLDOWN_S);
    } catch (e) {
      reportAuthError(e, "auth.resetPassword");
      setError(t(resetPasswordErrorKey(e)));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <AuthScaffold
      scrollRef={kb.scrollRef}
      onScrollY={kb.onScroll}
      keyboardHeight={kb.keyboardHeight}
      isCentered
    >
      <AuthBrandHeader
        title={t("login.title")}
        subtitle={t("login.subtitle")}
      />

      {envMissing ? <Banner tone="danger" description={t("auth.missingEnv")} /> : null}

      <AuthCard>
        {mode === "phone" ? (
          <View key="phone" style={styles.form}>
            <PhoneField
              fieldRef={phoneFieldRef}
              label={t("login.mobileLabel")}
              placeholder={t("login.mobilePlaceholder")}
              description={t("login.phoneHelp")}
              value={phone}
              onChangeText={(v) => {
                setPhone(sanitizePhoneKeystroke(v));
                clearMessages();
              }}
              onFocus={() => kb.onFieldFocus(phoneFieldRef)}
              onSubmitEditing={() => void onSendOtp()}
              isDisabled={busy}
              testID="login-phone-input"
            />
            <TermsConsent
              value={hasAgreed}
              onValueChange={(next) => {
                setHasAgreed(next);
                if (next) clearMessages();
              }}
              isDisabled={busy}
            />
            <GlowButton
              label={t("auth.sendOtp")}
              tone="brand"
              trailingIcon={ArrowRight}
              trailingPlacement="edge"
              isLoading={busy && !isGooglePending}
              isDisabled={isGooglePending}
              onPress={() => void onSendOtp()}
              testID="login-primary-cta"
            />
          </View>
        ) : (
          <View key="email" style={styles.form}>
            <GlassTextField
              fieldRef={emailFieldRef}
              label={t("auth.emailLabel")}
              placeholder={t("login.emailPlaceholder")}
              value={email}
              onChangeText={(v) => {
                setEmail(v);
                clearMessages();
              }}
              onFocus={() => kb.onFieldFocus(emailFieldRef)}
              onSubmitEditing={() => passwordInputRef.current?.focus()}
              isDisabled={busy}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="username"
              returnKeyType="next"
              submitBehavior="submit"
              testID="login-email-input"
            />
            <View style={styles.passwordBlock}>
              <PasswordField
                fieldRef={passwordFieldRef}
                inputRef={passwordInputRef}
                label={t("auth.passwordLabel")}
                placeholder={t("login.passwordPlaceholder")}
                value={password}
                onChangeText={(v) => {
                  setPassword(v);
                  clearMessages();
                }}
                onFocus={() => kb.onFieldFocus(passwordFieldRef)}
                onSubmitEditing={() => void onEmailSignIn()}
                isDisabled={busy}
                show={showPassword}
                onToggleShow={() => setShowPassword((s) => !s)}
                showLabel={t("auth.showPassword")}
                hideLabel={t("auth.hidePassword")}
              />
              <View style={styles.forgot}>
                <GlassLink
                  label={
                    resetCooldown > 0
                      ? t("auth.forgotPasswordResendIn", { seconds: resetCooldown })
                      : t("login.forgotPassword")
                  }
                  accessibilityHint={t("login.forgotHint")}
                  onPress={() => void onForgotPassword()}
                  isDisabled={busy || resetCooldown > 0}
                  size="sm"
                />
              </View>
            </View>
            <TermsConsent
              value={hasAgreed}
              onValueChange={(next) => {
                setHasAgreed(next);
                if (next) clearMessages();
              }}
              isDisabled={busy}
            />
            <GlowButton
              label={t("auth.signInCta")}
              tone="brand"
              trailingIcon={ArrowRight}
              trailingPlacement="edge"
              isLoading={busy && !isGooglePending}
              isDisabled={isGooglePending}
              onPress={() => void onEmailSignIn()}
              testID="login-primary-cta"
            />
          </View>
        )}

        {error ? <Banner tone="danger" description={error} /> : null}
        {notice ? <Banner tone="info" description={notice} /> : null}

        <OrDivider />
        <GoogleSignInButton
          onPress={() => void onGoogleSignIn()}
          isLoading={isGooglePending}
          isDisabled={busy}
        />

        {/* <View style={styles.switch}>
          <GlassLink
            label={mode === "phone" ? t("login.usePassword") : t("login.useOtp")}
            onPress={switchMode}
            isDisabled={busy}
            size="sm"
          />
        </View> */}
      </AuthCard>

      <AskWardenNote />
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  form: { gap: 20 },
  passwordBlock: { gap: 10 },
  forgot: { alignItems: "flex-end", paddingRight: 2 },
  switch: { alignItems: "center", minHeight: 32, justifyContent: "center" },
});
