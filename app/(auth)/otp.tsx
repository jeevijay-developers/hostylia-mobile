/**
 * Phone OTP (part of Phase 1 reference screen 1, Login).
 *
 * Same flow as Phase 0: 6-digit code (iOS / Android SMS autofill through
 * `oneTimeCode`), auto-verify on the 6th digit, 30s resend countdown (B6
 * `requestPhoneOtp`), dev stub, then `markFreshSignIn` →
 * `runPostLoginPipeline`. A rejected code is cleared so the next one can be
 * typed at once, and the input stays editable while verifying, so the
 * keyboard never closes and reopens. Liquid Glass look (light + dark) shared with
 * login: lockup + back, big title, one frosted card (number, code boxes,
 * Verify, Resend / Change number), Contact support below.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowRight, ShieldCheck } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AccessibilityInfo, StyleSheet, Text, type TextInput, View } from "react-native";

import { AuthBrandHeader, AuthCard, AuthScaffold, AskWardenNote } from "@/components/auth/AuthChrome";
import { OtpCodeInput } from "@/components/auth/OtpCodeInput";
import { Banner, GlassIconWell, GlassLink, GlowButton, haptics } from "@/design";
import { otpSendErrorKey, otpVerifyErrorKey, postLoginErrorKey, reportAuthError } from "@/features/auth/auth-errors";
import { markFreshSignIn } from "@/features/auth/biometric";
import { requestPhoneOtp, verifyPhoneOtp } from "@/features/auth/phone-otp";
import { authRoutes, runPostLoginPipeline } from "@/features/auth/post-login";
import {
  DEV_HARDCODED_OTP,
  DEV_OTP_STUB_ENABLED,
  enterAppWithDevOtp,
  isDevHardcodedOtp,
} from "@/lib/dev-otp";
import { useKeyboardFieldScroll } from "@/hooks/use-keyboard-field-scroll";
import { normalizeIndianMobile, otpCodeSchema } from "@/schemas/auth";
import { useGlassUi } from "@/theme/use-theme-colors";

const RESEND_SECONDS = 30;
const OTP_LENGTH = 6;

function paramToString(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function formatDisplayPhone(e164: string): string {
  const digits = e164.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return e164.startsWith("+") ? e164 : `+${digits}`;
}

export default function OtpScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const c = useGlassUi();
  const params = useLocalSearchParams<{ phone?: string | string[] }>();
  const kb = useKeyboardFieldScroll();
  const hiddenInputRef = useRef<TextInput>(null);
  const codeFieldRef = useRef<View>(null);
  const verifyingRef = useRef(false);
  const resendingRef = useRef(false);
  /** The code was accepted but the workspace failed to load: Verify only retries the load. */
  const signedInRef = useRef(false);
  /** True once `enterApp` has replaced this screen (no more state updates). */
  const navigatedRef = useRef(false);

  const rawPhone = paramToString(params.phone);
  const phone = normalizeIndianMobile(rawPhone) ?? "";

  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Only a rejected code turns the boxes red, never a failed resend. */
  const [codeInvalid, setCodeInvalid] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (!phone) {
      router.replace(authRoutes.login);
    }
  }, [phone, router]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = setInterval(() => {
      setSecondsLeft((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [secondsLeft]);

  // The countdown is not a live region (TalkBack read every tick while the user
  // typed the code, QA UX-3): announce once, when Resend becomes available.
  const prevSecondsRef = useRef(secondsLeft);
  useEffect(() => {
    if (prevSecondsRef.current > 0 && secondsLeft === 0) {
      AccessibilityInfo.announceForAccessibility(t("auth.resendAvailable"));
    }
    prevSecondsRef.current = secondsLeft;
  }, [secondsLeft, t]);

  /**
   * Session exists: run linking → invites → workspace, then route to the role
   * group. Sets `navigatedRef` so `onVerify` does not re-render this screen
   * while it animates out (see login.tsx: QA 03 Fabric addViewAt crash).
   */
  async function enterApp() {
    signedInRef.current = true;
    markFreshSignIn();
    haptics.success();
    const result = await runPostLoginPipeline({ force: true });
    navigatedRef.current = true;
    router.replace(result.href);
  }

  async function onVerify(code = otp) {
    if (verifyingRef.current) return;
    const token = code.trim();
    if (!otpCodeSchema.safeParse(token).success) {
      setError(t("auth.otpIncomplete"));
      setCodeInvalid(true);
      return;
    }
    verifyingRef.current = true;
    setBusy(true);
    setError(null);
    try {
      if (signedInRef.current) {
        await enterApp();
        return;
      }

      if (isDevHardcodedOtp(token)) {
        await enterAppWithDevOtp(phone);
        await enterApp();
        return;
      }

      if (DEV_OTP_STUB_ENABLED) {
        setError(t("auth.devOtpHint", { code: DEV_HARDCODED_OTP }));
        setCodeInvalid(true);
        setOtp("");
        haptics.error();
        return;
      }

      const verifyErr = await verifyPhoneOtp(phone, token);
      if (verifyErr) {
        setError(t(otpVerifyErrorKey(verifyErr)));
        setCodeInvalid(true);
        setOtp("");
        haptics.error();
        return;
      }
      await enterApp();
    } catch (e) {
      // Raw PostgREST / JWT / network text never reaches the banner (QA UX-1).
      reportAuthError(e, "auth.otpVerify");
      setError(t(postLoginErrorKey(e)));
      haptics.error();
    } finally {
      verifyingRef.current = false;
      // No state update on a screen that is animating out after a successful
      // sign-in (QA 03): it crashed Fabric on Android release builds.
      if (!navigatedRef.current) setBusy(false);
    }
  }

  async function onResend() {
    if (secondsLeft > 0 || verifyingRef.current || resendingRef.current) return;
    resendingRef.current = true;
    setBusy(true);
    setError(null);
    setCodeInvalid(false);
    try {
      if (DEV_OTP_STUB_ENABLED) {
        setOtp("");
        setSecondsLeft(RESEND_SECONDS);
        return;
      }
      await requestPhoneOtp(phone);
      setOtp("");
      setSecondsLeft(RESEND_SECONDS);
      haptics.impact();
    } catch (e) {
      setError(t(otpSendErrorKey(e)));
    } finally {
      resendingRef.current = false;
      setBusy(false);
    }
  }

  /** Back to the login screen underneath, with the number still filled in. */
  function goBack() {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(authRoutes.login);
  }

  function onOtpChange(value: string) {
    // Locked here rather than with `editable`, which would close the keyboard.
    if (verifyingRef.current || resendingRef.current) return;
    const next = value.replace(/\D/g, "").slice(0, OTP_LENGTH);
    setOtp(next);
    if (error) setError(null);
    setCodeInvalid(false);
    if (next.length === OTP_LENGTH) {
      void onVerify(next);
    }
  }

  const verifyDisabled = busy || otp.length < OTP_LENGTH;
  const displayPhone = formatDisplayPhone(phone);

  return (
    <AuthScaffold
      scrollRef={kb.scrollRef}
      onScrollY={kb.onScroll}
      keyboardHeight={kb.keyboardHeight}
      isCentered
    >
      <AuthBrandHeader
        onBack={goBack}
        title={t("auth.otpTitle")}
        subtitle={t("login.otpHint", { count: OTP_LENGTH })}
      />

      <AuthCard>
        <View style={styles.sentTo}>
          <GlassIconWell icon={ShieldCheck} size={48} />
          <View style={styles.sentToText}>
            <Text style={[styles.sentToLabel, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
              {t("login.otpSentTo")}
            </Text>
            <Text
              style={[styles.phone, { color: c.ink }]}
              accessibilityLabel={displayPhone.split("").join(" ")}
              maxFontSizeMultiplier={1.4}
            >
              {displayPhone}
            </Text>
          </View>
        </View>

        {DEV_OTP_STUB_ENABLED ? (
          <Banner tone="info" description={t("auth.devOtpHint", { code: DEV_HARDCODED_OTP })} />
        ) : null}

        <OtpCodeInput
          inputRef={hiddenInputRef}
          fieldRef={codeFieldRef}
          onFocus={() => kb.onFieldFocus(codeFieldRef)}
          value={otp}
          onChangeText={onOtpChange}
          length={OTP_LENGTH}
          isInvalid={codeInvalid}
          accessibilityLabel={t("auth.otpLabel")}
          accessibilityHint={t("login.otpHint", { count: OTP_LENGTH })}
        />

        {error ? <Banner tone="danger" description={error} /> : null}

        <GlowButton
          label={t("auth.verifyOtp")}
          tone="brand"
          trailingIcon={ArrowRight}
          trailingPlacement="edge"
          isLoading={busy}
          isDisabled={verifyDisabled}
          onPress={() => void onVerify()}
        />

        <View style={styles.links}>
          {secondsLeft > 0 ? (
            <Text style={[styles.countdown, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
              {t("auth.resendIn", { seconds: secondsLeft })}
            </Text>
          ) : (
            <GlassLink label={t("auth.resendOtp")} onPress={() => void onResend()} isDisabled={busy} size="sm" />
          )}
          <GlassLink
            label={t("auth.changePhone")}
            onPress={goBack}
            isDisabled={busy}
            size="sm"
          />
        </View>
      </AuthCard>

      <AskWardenNote />
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  sentTo: { flexDirection: "row", alignItems: "center", gap: 14 },
  sentToText: { flex: 1, minWidth: 0, gap: 2 },
  sentToLabel: { fontSize: 12, lineHeight: 16 },
  phone: { fontSize: 15.2, lineHeight: 20, fontWeight: "700", fontVariant: ["tabular-nums"] },
  links: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 44 },
  countdown: { fontSize: 12, lineHeight: 16, fontVariant: ["tabular-nums"] },
});
