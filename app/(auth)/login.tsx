/**
 * Login (Phase 1 reference screen 1).
 *
 * Phone | Email native segmented control, phone OTP (→ /otp), email +
 * password with forgot-password, apply link, legal footer, and the
 * biometric-unlock hint. All Phase 0 auth logic is unchanged: zod schemas
 * from src/schemas/auth.ts, B6 `requestPhoneOtp`, `signInWithPassword` →
 * `markFreshSignIn` → `runPostLoginPipeline`, the neutral reset-password
 * notice and the dev OTP stub.
 *
 * Material: a solid card on the background (content, not chrome), the CTA
 * is a solid primary button (the brand gradient is reserved for the brand
 * mark). Sections settle in with `Reveal`; the mode switch cross-fades.
 */
import { useRouter, type Href } from "expo-router";
import { Fingerprint, LogIn, MessageSquareText, ScanFace } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import Animated from "react-native-reanimated";

import {
  AuthBrandHeader,
  AuthFooterLink,
  AuthScaffold,
  PasswordField,
  PhoneField,
} from "@/components/auth/AuthChrome";
import { AuthLegalFooter } from "@/components/LegalLinks";
import {
  Banner,
  Button,
  Card,
  fadeIn,
  IconWell,
  Reveal,
  SegmentedControl,
  Text,
  TextInputField,
} from "@/design";
import { otpSendErrorKey, passwordSignInErrorKey, postLoginErrorKey, reportAuthError } from "@/features/auth/auth-errors";
import { getBiometricAvailability, markFreshSignIn, type BiometricKind } from "@/features/auth/biometric";
import { requestPhoneOtp } from "@/features/auth/phone-otp";
import { authRoutes, runPostLoginPipeline } from "@/features/auth/post-login";
import { useKeyboardFieldScroll } from "@/hooks/use-keyboard-field-scroll";
import { useOpenWebPage } from "@/hooks/use-open-web-page";
import { DEV_HARDCODED_OTP, DEV_OTP_STUB_ENABLED, DEV_TEST_ACCOUNTS } from "@/lib/dev-otp";
import { supabase } from "@/lib/supabase";
import { APPLY_URL, RESET_PASSWORD_REDIRECT_URL } from "@/lib/web-app";
import {
  emailLoginSchema,
  firstIssueKey,
  forgotPasswordSchema,
  phoneLoginSchema,
  sanitizePhoneKeystroke,
} from "@/schemas/auth";

type Mode = "phone" | "email";

/** "Sign in once, then turn on Face ID in Settings" (only when the device can). */
function BiometricHint() {
  const { t } = useTranslation();
  const [kind, setKind] = useState<BiometricKind>("none");

  useEffect(() => {
    let active = true;
    void getBiometricAvailability().then((a) => {
      if (active && a.available) setKind(a.kind);
    });
    return () => {
      active = false;
    };
  }, []);

  if (kind === "none") return null;
  const method = kind === "face" ? t("login.biometricFace") : t("login.biometricFingerprint");
  return (
    <View className="flex-row items-center gap-3 px-1" accessible accessibilityRole="text">
      <IconWell icon={kind === "face" ? ScanFace : Fingerprint} tone="brand" size={36} shape="circle" />
      <Text variant="footnote" color="muted" className="min-w-0 flex-1">
        {t("login.biometricHint", { method })}
      </Text>
    </View>
  );
}

export default function LoginScreen() {
  const { t } = useTranslation();
  const openWebPage = useOpenWebPage();
  const router = useRouter();
  const kb = useKeyboardFieldScroll();
  const phoneFieldRef = useRef<View>(null);
  const emailFieldRef = useRef<View>(null);
  const passwordFieldRef = useRef<View>(null);

  const [mode, setMode] = useState<Mode>("phone");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const envMissing =
    !process.env.EXPO_PUBLIC_SUPABASE_URL || !process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  function clearMessages() {
    if (error) setError(null);
    if (notice) setNotice(null);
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
      <Reveal index={0}>
        <AuthBrandHeader
          compact={kb.keyboardOpen}
          title={t("login.title")}
          subtitle={t("login.subtitle")}
        />
      </Reveal>

      {envMissing ? <Banner tone="danger" description={t("auth.missingEnv")} /> : null}

      <Reveal index={1}>
        <Card className="gap-5 p-5">
          <SegmentedControl<Mode>
            options={[
              { value: "phone", label: t("auth.phoneTab") },
              { value: "email", label: t("auth.emailTab") },
            ]}
            value={mode}
            onChange={(next) => {
              setMode(next);
              setError(null);
              setNotice(null);
            }}
            isDisabled={busy}
            accessibilityLabel={t("login.modeLabel")}
          />

          {mode === "phone" ? (
            <Animated.View key="phone" entering={fadeIn} style={{ gap: 20 }}>
              <PhoneField
                fieldRef={phoneFieldRef}
                label={t("auth.phoneNumber")}
                value={phone}
                onChangeText={(v) => {
                  setPhone(sanitizePhoneKeystroke(v));
                  clearMessages();
                }}
                onFocus={() => kb.onFieldFocus(phoneFieldRef)}
                onSubmitEditing={() => void onSendOtp()}
                isDisabled={busy}
                placeholder="98765 43210"
              />
              <Text variant="footnote" color="muted" className="-mt-2">
                {t("login.phoneHelp")}
              </Text>
              <Button
                label={t("auth.sendOtp")}
                icon={MessageSquareText}
                size="lg"
                isFullWidth
                isLoading={busy}
                haptic="impact"
                onPress={() => void onSendOtp()}
                testID="login-primary-cta"
              />
            </Animated.View>
          ) : (
            <Animated.View key="email" entering={fadeIn} style={{ gap: 16 }}>
              <TextInputField
                fieldRef={emailFieldRef}
                label={t("auth.emailLabel")}
                value={email}
                onChangeText={(v) => {
                  setEmail(v);
                  clearMessages();
                }}
                onFocus={() => kb.onFieldFocus(emailFieldRef)}
                isDisabled={busy}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="username"
                returnKeyType="next"
                placeholder={t("auth.emailPlaceholder")}
                testID="login-email-input"
              />
              <View className="gap-1">
                <PasswordField
                  fieldRef={passwordFieldRef}
                  label={t("auth.passwordLabel")}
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
                  placeholder={t("auth.passwordPlaceholder")}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint={t("login.forgotHint")}
                  onPress={() => void onForgotPassword()}
                  disabled={busy}
                  className="items-end justify-center self-end active:opacity-60"
                  style={{ minHeight: 44 }}
                >
                  <Text variant="subhead" color="primary" className="font-semibold">
                    {t("login.forgotPassword")}
                  </Text>
                </Pressable>
              </View>
              <Button
                label={t("auth.signInCta")}
                icon={LogIn}
                size="lg"
                isFullWidth
                isLoading={busy}
                haptic="impact"
                onPress={() => void onEmailSignIn()}
                testID="login-primary-cta"
              />
            </Animated.View>
          )}

          {error ? <Banner tone="danger" description={error} /> : null}
          {notice ? <Banner tone="info" description={notice} /> : null}
        </Card>
      </Reveal>

      <Reveal index={2}>
        <BiometricHint />
      </Reveal>

      {DEV_OTP_STUB_ENABLED && mode === "phone" ? (
        <Card surface="secondary" className="gap-1">
          <Text variant="footnote" className="font-semibold">
            {t("auth.devTestAccountsTitle")}
          </Text>
          {DEV_TEST_ACCOUNTS.map((account) => (
            <Text key={account.phoneSuffix} variant="caption1" color="muted">
              {t(`auth.devTestAccount.${account.role.toLowerCase()}`, {
                phone: account.displayPhone,
                code: DEV_HARDCODED_OTP,
              })}
            </Text>
          ))}
        </Card>
      ) : null}

      <Reveal index={3}>
        <View className="gap-1">
          <AuthFooterLink
            prompt={t("auth.newHere")}
            action={t("auth.applyToHostel")}
            onPress={() => openWebPage(APPLY_URL)}
          />
          <AuthLegalFooter />
        </View>
      </Reveal>
    </AuthScaffold>
  );
}
