/**
 * Phone OTP (part of Phase 1 reference screen 1, Login).
 *
 * Same flow as Phase 0: 6-digit code (iOS / Android SMS autofill through
 * `oneTimeCode`), auto-verify on the 6th digit, 30s resend countdown (B6
 * `requestPhoneOtp`), dev stub, then `markFreshSignIn` →
 * `runPostLoginPipeline`. Restyled on the design primitives and tokens:
 * light/dark and large text.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, PencilLine, ShieldCheck } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AccessibilityInfo, Pressable, StyleSheet, TextInput, View } from "react-native";

import { AuthScaffold } from "@/components/auth/AuthChrome";
import { Banner, Button, Card, cx, haptics, IconWell, Reveal, Text } from "@/design";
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
import { normalizeIndianMobile, otpCodeSchema } from "@/schemas/auth";
import { useCSSColor } from "@/theme/use-theme-colors";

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
  const muted = useCSSColor("mutedForeground");
  const params = useLocalSearchParams<{ phone?: string | string[] }>();
  const hiddenInputRef = useRef<TextInput>(null);
  const verifyingRef = useRef(false);

  const rawPhone = paramToString(params.phone);
  const phone = normalizeIndianMobile(rawPhone) ?? "";

  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const [focused, setFocused] = useState(false);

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

  /** Session exists: run linking → invites → workspace, then route to the role group. */
  async function enterApp() {
    markFreshSignIn();
    haptics.success();
    const result = await runPostLoginPipeline({ force: true });
    router.replace(result.href);
  }

  async function onVerify(code = otp) {
    if (verifyingRef.current) return;
    const token = code.trim();
    if (!otpCodeSchema.safeParse(token).success) {
      setError(t("auth.otpIncomplete"));
      return;
    }
    verifyingRef.current = true;
    setBusy(true);
    setError(null);
    try {
      if (isDevHardcodedOtp(token)) {
        await enterAppWithDevOtp(phone);
        await enterApp();
        return;
      }

      if (DEV_OTP_STUB_ENABLED) {
        setError(t("auth.devOtpHint", { code: DEV_HARDCODED_OTP }));
        haptics.error();
        return;
      }

      const verifyErr = await verifyPhoneOtp(phone, token);
      if (verifyErr) {
        setError(t(otpVerifyErrorKey(verifyErr)));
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
      setBusy(false);
    }
  }

  async function onResend() {
    if (secondsLeft > 0) return;
    setBusy(true);
    setError(null);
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
      setBusy(false);
    }
  }

  function goBack() {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(authRoutes.login);
  }

  function onOtpChange(value: string) {
    const next = value.replace(/\D/g, "").slice(0, OTP_LENGTH);
    setOtp(next);
    if (error) setError(null);
    if (next.length === OTP_LENGTH) {
      void onVerify(next);
    }
  }

  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => otp[i] ?? "");
  const verifyDisabled = busy || otp.length < OTP_LENGTH;
  const displayPhone = formatDisplayPhone(phone);

  return (
    <AuthScaffold>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("common.back")}
        onPress={goBack}
        className="-ml-2 flex-row items-center gap-1 self-start px-2 active:opacity-60"
        style={{ minHeight: 44 }}
      >
        <ChevronLeft size={22} color={muted} strokeWidth={2} />
        <Text variant="callout" color="muted">
          {t("common.back")}
        </Text>
      </Pressable>

      <Reveal index={0}>
        <View className="items-center gap-3">
          <IconWell icon={ShieldCheck} tone="brand" size={64} shape="circle" />
          <Text variant="title1" className="text-center tracking-tight">
            {t("auth.otpTitle")}
          </Text>
          <Text variant="callout" color="muted" className="text-center">
            {t("login.otpSentTo")}
          </Text>
          <Text
            variant="headline"
            className="text-center"
            style={{ fontVariant: ["tabular-nums"] }}
            accessibilityLabel={displayPhone.split("").join(" ")}
          >
            {displayPhone}
          </Text>
        </View>
      </Reveal>

      <Reveal index={1}>
        <Card className="gap-5 p-5">
          {DEV_OTP_STUB_ENABLED ? (
            <Banner tone="info" description={t("auth.devOtpHint", { code: DEV_HARDCODED_OTP })} />
          ) : null}

          <Pressable
            accessibilityRole="none"
            onPress={() => hiddenInputRef.current?.focus()}
            style={{ position: "relative" }}
          >
            <View className="flex-row gap-2" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {digits.map((digit, index) => {
                const isActive = focused && index === Math.min(otp.length, OTP_LENGTH - 1);
                return (
                  <View
                    key={index}
                    className={cx(
                      "flex-1 items-center justify-center rounded-2xl bg-default",
                      error
                        ? "border-2 border-destructive"
                        : isActive
                          ? "border-2 border-primary"
                          : "border border-border",
                    )}
                    style={{ height: 58, maxWidth: 60, borderCurve: "continuous" }}
                  >
                    <Text variant="title2" style={{ fontVariant: ["tabular-nums"] }}>
                      {digit}
                    </Text>
                  </View>
                );
              })}
            </View>
            <TextInput
              ref={hiddenInputRef}
              value={otp}
              onChangeText={onOtpChange}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={OTP_LENGTH}
              caretHidden
              autoFocus
              editable={!busy}
              style={styles.hiddenInput}
              accessibilityLabel={t("auth.otpLabel")}
              accessibilityHint={t("login.otpHint", { count: OTP_LENGTH })}
            />
          </Pressable>

          {error ? <Banner tone="danger" description={error} /> : null}

          <Button
            label={t("auth.verifyOtp")}
            size="lg"
            isFullWidth
            isLoading={busy}
            isDisabled={verifyDisabled}
            onPress={() => void onVerify()}
          />

          <View className="flex-row flex-wrap items-center justify-between gap-2">
            {secondsLeft > 0 ? (
              <Text
                variant="subhead"
                color="muted"
                style={{ fontVariant: ["tabular-nums"], minHeight: 44, textAlignVertical: "center" }}
              >
                {t("auth.resendIn", { seconds: secondsLeft })}
              </Text>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("auth.resendOtp")}
                accessibilityState={{ disabled: busy }}
                onPress={() => void onResend()}
                disabled={busy}
                className="justify-center active:opacity-60"
                style={{ minHeight: 44 }}
              >
                <Text variant="subhead" color="primary" className="font-semibold">
                  {t("auth.resendOtp")}
                </Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace(authRoutes.login)}
              className="flex-row items-center gap-1.5 active:opacity-60"
              style={{ minHeight: 44 }}
            >
              <PencilLine size={16} color={muted} strokeWidth={2} />
              <Text variant="subhead" color="muted">
                {t("auth.changePhone")}
              </Text>
            </Pressable>
          </View>
        </Card>
      </Reveal>
    </AuthScaffold>
  );
}

const styles = StyleSheet.create({
  hiddenInput: {
    ...StyleSheet.absoluteFill,
    opacity: 0.02,
    color: "transparent",
  },
});
