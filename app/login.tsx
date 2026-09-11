import { makeRedirectUri } from "expo-auth-session";
import { type Href, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  AuthBrandHeader,
  AuthError,
  AuthFooterLink,
  AuthScaffold,
  FieldLabel,
  GoogleButton,
  NavyButton,
  OrDivider,
  PhoneField,
} from "@/components/auth/AuthChrome";
import { AuthLegalFooter } from "@/components/LegalLinks";
import { useKeyboardFieldScroll } from "@/hooks/use-keyboard-field-scroll";
import { resolveAndGo } from "@/lib/auth-session";
import { DEV_HARDCODED_OTP, DEV_OTP_STUB_ENABLED, DEV_TEST_ACCOUNTS } from "@/lib/dev-otp";
import { phoneLooksValid, toE164Phone } from "@/lib/phone";
import { supabase } from "@/lib/supabase";

WebBrowser.maybeCompleteAuthSession();

export default function LoginScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const kb = useKeyboardFieldScroll();
  const phoneFieldRef = useRef<View>(null);

  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const envMissing =
    !process.env.EXPO_PUBLIC_SUPABASE_URL ||
    !process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  async function onGoogleSignIn() {
    setBusy(true);
    setError(null);
    try {
      const redirectTo = makeRedirectUri({ scheme: "hostylia", path: "login" });
      const { data, error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo, skipBrowserRedirect: true },
      });
      if (oauthErr) {
        setError(oauthErr.message);
        return;
      }
      if (!data.url) {
        setError(t("common.errorGeneric"));
        return;
      }
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type !== "success" || !("url" in result) || !result.url) return;
      const url = result.url;
      const hash = url.includes("#") ? url.split("#")[1] : url.split("?")[1];
      const params = new URLSearchParams(hash ?? "");
      const access_token = params.get("access_token");
      const refresh_token = params.get("refresh_token");
      if (!access_token || !refresh_token) {
        setError(t("common.errorGeneric"));
        return;
      }
      const { error: sessionErr } = await supabase.auth.setSession({
        access_token,
        refresh_token,
      });
      if (sessionErr) {
        setError(sessionErr.message);
        return;
      }
      await resolveAndGo(router);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  }

  async function onSendOtp() {
    if (!phoneLooksValid(phone)) {
      setError(t("auth.phoneRequired"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const e164 = toE164Phone(phone);

      // Temporary: SMS provider not configured — skip Supabase phone OTP.
      if (DEV_OTP_STUB_ENABLED) {
        router.push({
          pathname: "/otp",
          params: { phone: e164 },
        } as Href);
        return;
      }

      const { error: otpErr } = await supabase.auth.signInWithOtp({
        phone: e164,
      });
      if (otpErr) {
        setError(otpErr.message);
        return;
      }
      router.push({
        pathname: "/otp",
        params: { phone: e164 },
      } as Href);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScaffold scrollRef={kb.scrollRef} onScrollY={kb.onScroll}>
      <AuthBrandHeader compact={kb.keyboardOpen} />

      {envMissing ? (
        <View
          style={{
            marginBottom: 16,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: "rgba(159,47,45,0.15)",
            backgroundColor: "#FDEBEC",
            paddingHorizontal: 12,
            paddingVertical: 10,
          }}
        >
          <Text style={{ fontSize: 13, color: "#9F2F2D", lineHeight: 18 }}>
            {t("auth.missingEnv")}
          </Text>
        </View>
      ) : null}

      <GoogleButton
        label={t("auth.continueWithGoogle")}
        onPress={() => void onGoogleSignIn()}
        disabled={busy}
      />

      <OrDivider label={t("auth.orWithPhone")} />

      <FieldLabel>{t("auth.phoneNumber")}</FieldLabel>
      <PhoneField
        fieldRef={phoneFieldRef}
        value={phone}
        onChangeText={(v) => {
          setPhone(v);
          if (error) setError(null);
        }}
        onFocus={() => kb.onFieldFocus(phoneFieldRef)}
        accessibilityLabel={t("auth.phoneNumber")}
        placeholder="98765 43210"
      />

      <View style={{ marginTop: 20 }}>
        <NavyButton
          label={t("auth.sendOtp")}
          onPress={() => void onSendOtp()}
          loading={busy}
        />
      </View>

      <AuthError message={error} />

      {DEV_OTP_STUB_ENABLED ? (
        <View
          style={{
            marginTop: 16,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: "rgba(47,111,237,0.2)",
            backgroundColor: "rgba(47,111,237,0.06)",
            paddingHorizontal: 12,
            paddingVertical: 10,
          }}
        >
          <Text style={{ fontSize: 13, color: "#2F6FED", lineHeight: 18 }}>
            {t("auth.devTestAccountsTitle")}
          </Text>
          {DEV_TEST_ACCOUNTS.map((account) => (
            <Text
              key={account.phoneSuffix}
              style={{ fontSize: 12, color: "#5A6478", lineHeight: 18, marginTop: 4 }}
            >
              {t(`auth.devTestAccount.${account.role.toLowerCase()}`, {
                phone: account.displayPhone,
                code: DEV_HARDCODED_OTP,
              })}
            </Text>
          ))}
        </View>
      ) : null}

      <AuthFooterLink
        prompt={t("auth.noAccount")}
        action={t("auth.signUp")}
        onPress={() => router.push("/signup" as Href)}
      />
      <AuthLegalFooter />
    </AuthScaffold>
  );
}
