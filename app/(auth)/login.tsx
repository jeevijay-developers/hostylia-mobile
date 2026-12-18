/**
 * Login (Liquid Glass, light + dark).
 *
 * Lockup, "Welcome back", then one frosted card with two sign-in methods,
 * switched by the link under the button (as on web, a mobile number signs in
 * by OTP and a password goes with an email address):
 * - mobile (default): "+91" field → Send OTP (→ /otp)
 * - email: email + password with the eye toggle, Forgot password? → Sign in
 * Above the button: the Terms / Privacy consent checkbox (the button stays
 * disabled until it is ticked). Below the card: Contact support and the
 * biometric hint. All auth logic is unchanged: zod schemas from
 * src/schemas/auth.ts, B6 `requestPhoneOtp`, `signInWithPassword` →
 * `markFreshSignIn` → `runPostLoginPipeline`, the neutral reset-password
 * notice and the dev OTP stub.
 */
import { useRouter, type Href } from "expo-router";
import { ArrowRight } from "lucide-react-native";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, type TextInput, View } from "react-native";

import {
  AuthBrandHeader,
  AuthCard,
  AuthScaffold,
  ContactSupportLink,
} from "@/components/auth/AuthChrome";
import { PasswordField, PhoneField } from "@/components/auth/AuthFields";
import { BiometricHint } from "@/components/auth/BiometricHint";
import { TermsConsent } from "@/components/LegalLinks";
import { Banner, GlassLink, GlassTextField, GlowButton } from "@/design";
import { otpSendErrorKey, passwordSignInErrorKey, postLoginErrorKey, reportAuthError } from "@/features/auth/auth-errors";
import { markFreshSignIn } from "@/features/auth/biometric";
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
  const [hasAgreed, setHasAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
    if (!hasAgreed) {
      setError(t("auth.consentRequired"));
      return;
    }
    const parsed = phoneLoginSchema.safeParse({ phone });
    if (!parsed.success) {
      setError(t(firstIssueKey(parsed.error)));
      return;
    }
    const e164 = parsed.data.phone;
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
      setBusy(false);
    }
  }

  async function onEmailSignIn() {
    if (!hasAgreed) {
      setError(t("auth.consentRequired"));
      return;
    }
    const parsed = emailLoginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(t(firstIssueKey(parsed.error)));
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: signInErr } = await supabase.auth.signInWithPassword(parsed.data);
      if (signInErr) {
        setError(t(passwordSignInErrorKey(signInErr.message)));
        return;
      }
      markFreshSignIn();
      const result = await runPostLoginPipeline({ force: true });
      router.replace(result.href);
    } catch (e) {
      // Raw PostgREST / JWT / network text never reaches the banner (QA UX-1).
      reportAuthError(e, "auth.passwordSignIn");
      setError(t(postLoginErrorKey(e)));
    } finally {
      setBusy(false);
    }
  }

  async function onForgotPassword() {
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(t(email.trim() ? firstIssueKey(parsed.error) : "auth.enterEmailFirst"));
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
        redirectTo: RESET_PASSWORD_REDIRECT_URL,
      });
      // Neutral either way, so the screen never reveals whether an account exists.
      if (resetErr && /too many|rate limit/i.test(resetErr.message)) {
        setError(t("auth.errors.rateLimited"));
      } else {
        setNotice(t("auth.forgotPasswordNeutral"));
      }
    } catch {
      setNotice(t("auth.forgotPasswordNeutral"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScaffold scrollRef={kb.scrollRef} onScrollY={kb.onScroll}>
      <AuthBrandHeader title={t("login.title")} subtitle={t("login.subtitle")} />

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
              isLoading={busy}
              isDisabled={!hasAgreed}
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
                  label={t("login.forgotPassword")}
                  accessibilityHint={t("login.forgotHint")}
                  onPress={() => void onForgotPassword()}
                  isDisabled={busy}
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
              isLoading={busy}
              isDisabled={!hasAgreed}
              onPress={() => void onEmailSignIn()}
              testID="login-primary-cta"
            />
          </View>
        )}

        {error ? <Banner tone="danger" description={error} /> : null}
        {notice ? <Banner tone="info" description={notice} /> : null}

        <View style={styles.switch}>
          <GlassLink
            label={mode === "phone" ? t("login.usePassword") : t("login.useOtp")}
            onPress={switchMode}
            isDisabled={busy}
          />
        </View>
      </AuthCard>

      <ContactSupportLink />

      <BiometricHint />
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  form: { gap: 20 },
  passwordBlock: { gap: 10 },
  forgot: { alignItems: "flex-end", paddingRight: 2 },
  switch: { alignItems: "center", minHeight: 32, justifyContent: "center" },
});
