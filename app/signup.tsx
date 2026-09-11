import { Check, MapPin, Search, User } from "lucide-react-native";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View, Linking } from "react-native";
import { useTranslation } from "react-i18next";

import {
  AuthBrandHeader,
  AuthError,
  AuthFieldShell,
  AuthFooterLink,
  AuthScaffold,
  FieldLabel,
  NavyButton,
  PasswordField,
  PhoneField,
} from "@/components/auth/AuthChrome";
import { useKeyboardFieldScroll } from "@/hooks/use-keyboard-field-scroll";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  INTENDED_STUDENT_ROLE,
  resolveAndGo,
  syncProfileAfterAuth,
} from "@/lib/auth-session";
import {
  DEV_HARDCODED_OTP,
  DEV_OTP_STUB_ENABLED,
  isDevHardcodedOtp,
} from "@/lib/dev-otp";
import { phoneLooksValid, toE164Phone } from "@/lib/phone";
import {
  searchRegisteredResidences,
  type ResidenceHit,
} from "@/lib/residences";
import { supabase } from "@/lib/supabase";
import { colors } from "@/theme/colors";
import { AuthLegalFooter } from "@/components/LegalLinks";
import { PRIVACY_POLICY_URL, TERMS_OF_SERVICE_URL } from "@/lib/legal";

export default function SignupScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const kb = useKeyboardFieldScroll();

  const nameRef = useRef<View>(null);
  const phoneRef = useRef<View>(null);
  const residenceRef = useRef<View>(null);
  const passwordRef = useRef<View>(null);
  const otpRef = useRef<View>(null);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [residenceQuery, setResidenceQuery] = useState("");
  const debouncedResidenceQuery = useDebouncedValue(residenceQuery, 300);
  const [selectedResidence, setSelectedResidence] =
    useState<ResidenceHit | null>(null);
  const [hits, setHits] = useState<ResidenceHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [otp, setOtp] = useState("");
  const [awaitingOtp, setAwaitingOtp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedResidence) {
      setHits([]);
      return;
    }

    const q = debouncedResidenceQuery.trim();
    if (q.length < 1) {
      setHits([]);
      return;
    }

    let cancelled = false;
    setSearching(true);
    void (async () => {
      try {
        const next = await searchRegisteredResidences(q, 8);
        if (!cancelled) setHits(next);
      } finally {
        if (!cancelled) setSearching(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [debouncedResidenceQuery, selectedResidence]);

  async function finishSignup() {
    await syncProfileAfterAuth({
      fullName,
      phone: toE164Phone(phone),
    });
    await resolveAndGo(router);
  }

  async function onCreateAccount() {
    if (!fullName.trim()) {
      setError(t("auth.nameRequired"));
      return;
    }
    if (!phoneLooksValid(phone)) {
      setError(t("auth.phoneRequired"));
      return;
    }
    if (!selectedResidence) {
      setError(t("auth.residenceRequired"));
      return;
    }
    if (password.length < 6) {
      setError(t("auth.passwordMin"));
      return;
    }
    if (!agreed) {
      setError(t("auth.mustAgree"));
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const e164 = toE164Phone(phone);
      const meta = {
        full_name: fullName.trim(),
        intended_role: INTENDED_STUDENT_ROLE,
        phone: e164,
        residence_query: selectedResidence.name,
        property_id: selectedResidence.id,
        property_slug: selectedResidence.slug,
      };

      // Dev stub: skip SMS provider and show OTP step (use 123456).
      if (DEV_OTP_STUB_ENABLED) {
        setAwaitingOtp(true);
        return;
      }

      const { data, error: signErr } = await supabase.auth.signUp({
        phone: e164,
        password,
        options: { data: meta },
      });

      if (signErr) {
        setError(signErr.message);
        return;
      }

      if (data.session) {
        await finishSignup();
        return;
      }

      setAwaitingOtp(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  }

  async function onVerifySignupOtp() {
    if (otp.trim().length < 6) {
      setError(t("auth.otpIncomplete"));
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const e164 = toE164Phone(phone);
      const digits = e164.replace(/\D/g, "");
      const stubEmail = `signup.${digits}@dev.hostylia.local`;
      const meta = {
        full_name: fullName.trim(),
        intended_role: INTENDED_STUDENT_ROLE,
        phone: e164,
        residence_query: selectedResidence?.name ?? null,
        property_id: selectedResidence?.id ?? null,
        property_slug: selectedResidence?.slug ?? null,
      };

      if (isDevHardcodedOtp(otp)) {
        const existing = await supabase.auth.signInWithPassword({
          email: stubEmail,
          password,
        });
        if (!existing.error && existing.data.session) {
          await supabase.auth.updateUser({ data: meta });
          await finishSignup();
          return;
        }

        const created = await supabase.auth.signUp({
          email: stubEmail,
          password,
          options: { data: meta },
        });
        if (created.error) {
          setError(created.error.message);
          return;
        }
        if (!created.data.session) {
          const retry = await supabase.auth.signInWithPassword({
            email: stubEmail,
            password,
          });
          if (retry.error || !retry.data.session) {
            setError(
              retry.error?.message ??
                t("auth.devOtpHint", { code: DEV_HARDCODED_OTP }),
            );
            return;
          }
        }
        await finishSignup();
        return;
      }

      if (DEV_OTP_STUB_ENABLED) {
        setError(t("auth.devOtpHint", { code: DEV_HARDCODED_OTP }));
        return;
      }

      const { error: verifyErr } = await supabase.auth.verifyOtp({
        phone: e164,
        token: otp.trim(),
        type: "sms",
      });
      if (verifyErr) {
        setError(verifyErr.message);
        return;
      }
      await finishSignup();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  }

  function pickResidence(hit: ResidenceHit) {
    setSelectedResidence(hit);
    setResidenceQuery(hit.city ? `${hit.name}, ${hit.city}` : hit.name);
    setHits([]);
  }

  function onResidenceChange(value: string) {
    setResidenceQuery(value);
    if (selectedResidence) setSelectedResidence(null);
    if (error) setError(null);
  }

  return (
    <AuthScaffold scrollRef={kb.scrollRef} onScrollY={kb.onScroll}>
      <AuthBrandHeader
        title={t("auth.joinTitle")}
        compact={kb.keyboardOpen}
      />

      {awaitingOtp ? (
        <View>
          <Text
            style={{
              fontSize: 15,
              color: "#6B7280",
              lineHeight: 22,
              marginBottom: 16,
            }}
          >
            {t("auth.otpSentPrefix")}
            <Text style={{ color: "#111827", fontWeight: "700" }}>
              {toE164Phone(phone)}
            </Text>
          </Text>
          {DEV_OTP_STUB_ENABLED ? (
            <Text
              style={{
                fontSize: 13,
                color: "#6B7280",
                marginBottom: 12,
                lineHeight: 18,
              }}
            >
              {t("auth.devOtpHint", { code: DEV_HARDCODED_OTP })}
            </Text>
          ) : null}
          <FieldLabel>{t("auth.otpLabel")}</FieldLabel>
          <AuthFieldShell fieldRef={otpRef}>
            <TextInput
              style={{ flex: 1, fontSize: 18, letterSpacing: 6, color: "#111827" }}
              keyboardType="number-pad"
              placeholder="••••••"
              placeholderTextColor="#9CA3AF"
              value={otp}
              onChangeText={setOtp}
              maxLength={6}
              onFocus={() => kb.onFieldFocus(otpRef)}
              accessibilityLabel={t("auth.otpLabel")}
              testID="signup-otp"
              autoFocus
            />
          </AuthFieldShell>
          <View style={{ marginTop: 18 }}>
            <NavyButton
              label={t("auth.verifyOtp")}
              onPress={() => void onVerifySignupOtp()}
              loading={busy}
            />
          </View>
        </View>
      ) : (
        <View style={{ gap: 14 }}>
          <View>
            <FieldLabel>{t("auth.fullName")}</FieldLabel>
            <AuthFieldShell fieldRef={nameRef}>
              <User size={18} color="#9CA3AF" strokeWidth={1.8} />
              <TextInput
                style={{
                  flex: 1,
                  marginLeft: 10,
                  fontSize: 15,
                  color: "#111827",
                  paddingVertical: 0,
                }}
                autoCapitalize="words"
                placeholder={t("auth.fullNamePlaceholder")}
                placeholderTextColor="#9CA3AF"
                value={fullName}
                onChangeText={setFullName}
                onFocus={() => kb.onFieldFocus(nameRef)}
                accessibilityLabel={t("auth.fullName")}
                testID="signup-full-name"
              />
            </AuthFieldShell>
          </View>

          <View>
            <FieldLabel>{t("auth.phoneNumber")}</FieldLabel>
            <PhoneField
              fieldRef={phoneRef}
              value={phone}
              onChangeText={setPhone}
              onFocus={() => kb.onFieldFocus(phoneRef)}
              accessibilityLabel={t("auth.phoneNumber")}
              placeholder="98765 43210"
            />
          </View>

          <View>
            <FieldLabel>{t("auth.residence")}</FieldLabel>
            <AuthFieldShell fieldRef={residenceRef}>
              <MapPin size={18} color="#9CA3AF" strokeWidth={1.8} />
              <TextInput
                style={{
                  flex: 1,
                  marginHorizontal: 10,
                  fontSize: 15,
                  color: "#111827",
                  paddingVertical: 0,
                }}
                placeholder={t("auth.residencePlaceholder")}
                placeholderTextColor="#9CA3AF"
                value={residenceQuery}
                onChangeText={onResidenceChange}
                onFocus={() => {
                  kb.onFieldFocus(residenceRef);
                  if (!selectedResidence && residenceQuery.trim().length >= 1) {
                    void searchRegisteredResidences(residenceQuery, 8).then(
                      setHits,
                    );
                  }
                }}
                accessibilityLabel={t("auth.residence")}
                testID="signup-residence"
                autoCorrect={false}
              />
              <Search size={18} color="#9CA3AF" strokeWidth={1.8} />
            </AuthFieldShell>

            {searching && hits.length === 0 ? (
              <Text style={{ marginTop: 8, fontSize: 12, color: "#9CA3AF" }}>
                {t("auth.residenceSearching")}
              </Text>
            ) : null}

            {hits.length > 0 ? (
              <View
                style={{
                  marginTop: 6,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: "#E5E7EB",
                  backgroundColor: "#FFFFFF",
                  overflow: "hidden",
                }}
              >
                {hits.map((hit, index) => (
                  <Pressable
                    key={hit.id}
                    testID={`residence-hit-${hit.slug ?? hit.id}`}
                    onPress={() => pickResidence(hit)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 12,
                      borderTopWidth: index === 0 ? 0 : 1,
                      borderTopColor: "#F3F4F6",
                    }}
                  >
                    <Text
                      style={{ fontSize: 14, color: "#111827", fontWeight: "600" }}
                    >
                      {hit.name}
                    </Text>
                    {hit.city ? (
                      <Text style={{ fontSize: 12, color: "#9CA3AF", marginTop: 2 }}>
                        {hit.city}
                      </Text>
                    ) : null}
                  </Pressable>
                ))}
              </View>
            ) : null}

            {!searching &&
            residenceQuery.trim().length >= 1 &&
            !selectedResidence &&
            hits.length === 0 ? (
              <Text style={{ marginTop: 8, fontSize: 12, color: "#9CA3AF" }}>
                {t("auth.residenceNoMatches")}
              </Text>
            ) : null}
          </View>

          <View>
            <FieldLabel>{t("auth.passwordLabel")}</FieldLabel>
            <PasswordField
              fieldRef={passwordRef}
              value={password}
              onChangeText={setPassword}
              onFocus={() => kb.onFieldFocus(passwordRef)}
              show={showPassword}
              onToggleShow={() => setShowPassword((v) => !v)}
              showLabel={t("auth.showPassword")}
              hideLabel={t("auth.hidePassword")}
              placeholder="••••••••"
              accessibilityLabel={t("auth.passwordLabel")}
            />
          </View>

          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            testID="signup-agree"
            onPress={() => setAgreed((v) => !v)}
            style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 4 }}
          >
            <View
              style={{
                width: 18,
                height: 18,
                borderRadius: 4,
                borderWidth: 1.5,
                borderColor: agreed ? colors.foreground : "#D1D5DB",
                backgroundColor: agreed ? colors.foreground : "#FFFFFF",
                alignItems: "center",
                justifyContent: "center",
                marginTop: 1,
              }}
            >
              {agreed ? <Check size={12} color="#FFFFFF" strokeWidth={3} /> : null}
            </View>
            <Text style={{ flex: 1, fontSize: 12, color: "#6B7280", lineHeight: 18 }}>
              {t("auth.agreePrefix")}{" "}
              <Text
                style={{ fontWeight: "700", color: "#111827" }}
                onPress={() => void Linking.openURL(TERMS_OF_SERVICE_URL)}
                accessibilityRole="link"
              >
                {t("auth.termsService")}
              </Text>{" "}
              {t("auth.termsAnd")}{" "}
              <Text
                style={{ fontWeight: "700", color: "#111827" }}
                onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)}
                accessibilityRole="link"
              >
                {t("auth.privacyPolicy")}
              </Text>
              .
            </Text>
          </Pressable>

          <View style={{ marginTop: 4 }}>
            <NavyButton
              label={t("auth.createAccount")}
              onPress={() => void onCreateAccount()}
              loading={busy}
            />
          </View>
        </View>
      )}

      <AuthError message={error} />

      <AuthFooterLink
        prompt={t("auth.alreadyAccount")}
        action={t("auth.signIn")}
        onPress={() => router.replace("/login")}
      />
      <AuthLegalFooter />
    </AuthScaffold>
  );
}
