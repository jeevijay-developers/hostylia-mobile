import { useRouter } from "expo-router";
import {
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
} from "lucide-react-native";
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  ActivityIndicator,
  Dimensions,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  Rect,
  Stop,
} from "react-native-svg";
import { useTranslation } from "react-i18next";

import { BrandLockup } from "@/components/BrandLockup";
import { LoginBackground } from "@/components/LoginBackground";
import { destinationForRole } from "@/lib/role-redirect";
import { supabase } from "@/lib/supabase";
import type { AppRole } from "@/lib/user-role";
import { colors } from "@/theme/colors";

type AuthMode = "email" | "phone";

// ─── Gradient CTA button ───────────────────────────────────────────────────

interface GradientButtonProps {
  label: string;
  onPress: () => void;
  isLoading?: boolean;
  disabled?: boolean;
  width: number;
}

function GradientButton({
  label,
  onPress,
  isLoading,
  disabled,
  width,
}: GradientButtonProps) {
  const H = 54;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled ?? isLoading}
      onPress={onPress}
      style={({ pressed }) => ({
        height: H,
        borderRadius: 14,
        overflow: "hidden",
        opacity: pressed ? 0.88 : 1,
      })}
    >
      {/* Gradient background via SVG */}
      <Svg
        width={width}
        height={H}
        style={{ position: "absolute", top: 0, left: 0 }}
        pointerEvents="none"
      >
        <Defs>
          <SvgLinearGradient id="ctaGrad" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#00696F" />
            <Stop offset="1" stopColor="#00B4B4" />
          </SvgLinearGradient>
        </Defs>
        <Rect width={width} height={H} rx={14} fill="url(#ctaGrad)" />
      </Svg>

      {/* Overlay content */}
      <View
        style={{
          height: H,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
        }}
      >
        {isLoading ? (
          <ActivityIndicator color="#FFFFFF" size="small" />
        ) : (
          <>
            <Text
              style={{
                color: "#FFFFFF",
                fontSize: 15,
                fontWeight: "600",
                letterSpacing: 0.2,
              }}
            >
              {label}
            </Text>
            <ArrowRight size={18} color="#FFFFFF" strokeWidth={2.2} />
          </>
        )}
      </View>
    </Pressable>
  );
}

// ─── Input field with left icon ────────────────────────────────────────────

interface IconInputProps {
  icon: React.ReactNode;
  rightSlot?: React.ReactNode;
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  secureTextEntry?: boolean;
  keyboardType?: TextInput["props"]["keyboardType"];
  autoCapitalize?: TextInput["props"]["autoCapitalize"];
  autoComplete?: TextInput["props"]["autoComplete"];
  editable?: boolean;
  maxLength?: number;
  onFocus?: () => void;
  accessibilityLabel: string;
  fieldRef?: RefObject<View | null>;
}

function IconInput({
  icon,
  rightSlot,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  keyboardType,
  autoCapitalize,
  autoComplete,
  editable,
  maxLength,
  onFocus,
  accessibilityLabel,
  fieldRef,
}: IconInputProps) {
  return (
    <View
      ref={fieldRef}
      style={{
        flexDirection: "row",
        alignItems: "center",
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.background,
        height: 52,
      }}
    >
      <View
        style={{
          paddingLeft: 14,
          paddingRight: 8,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {icon}
      </View>
      <TextInput
        style={{
          flex: 1,
          fontSize: 14,
          color: colors.foreground,
          paddingVertical: 0,
          paddingRight: rightSlot ? 0 : 14,
          height: 52,
        }}
        placeholder={placeholder}
        placeholderTextColor={colors.mutedForeground}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize ?? "none"}
        autoComplete={autoComplete}
        editable={editable}
        maxLength={maxLength}
        onFocus={onFocus}
        accessibilityLabel={accessibilityLabel}
      />
      {rightSlot ? (
        <View style={{ paddingRight: 4 }}>{rightSlot}</View>
      ) : null}
    </View>
  );
}

// ─── Main screen ───────────────────────────────────────────────────────────

export default function LoginScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  // Button fills card width; card has px-6 = 24dp padding each side
  const btnWidth = Math.max(1, screenWidth - insets.left - insets.right - 48);

  const scrollRef = useRef<ScrollView>(null);
  const scrollYRef = useRef(0);
  const keyboardHeightRef = useRef(0);
  const focusedFieldRef = useRef<View | null>(null);
  const phoneFieldRef = useRef<View>(null);
  const otpFieldRef = useRef<View>(null);
  const emailFieldRef = useRef<View>(null);
  const passwordFieldRef = useRef<View>(null);

  const [mode, setMode] = useState<AuthMode>("phone");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const envMissing =
    !process.env.EXPO_PUBLIC_SUPABASE_URL ||
    !process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  // ── Keyboard scroll nudging ──────────────────────────────────────────────

  function ensureFocusedFieldVisible() {
    const target = focusedFieldRef.current;
    if (!target) return;
    target.measureInWindow((_x, windowY, _w, height) => {
      const screenHeight = Dimensions.get("window").height;
      const kb = keyboardHeightRef.current;
      const visibleBottom = screenHeight - kb - 24;
      const fieldBottom = windowY + height + 8;
      if (fieldBottom <= visibleBottom) return;
      scrollRef.current?.scrollTo({
        y: scrollYRef.current + (fieldBottom - visibleBottom),
        animated: true,
      });
    });
  }

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

    const showSub = Keyboard.addListener(showEvent, (e) => {
      keyboardHeightRef.current = e.endCoordinates.height;
      setKeyboardHeight(e.endCoordinates.height);
      requestAnimationFrame(() => {
        setTimeout(
          ensureFocusedFieldVisible,
          Platform.OS === "android" ? 50 : 0,
        );
      });
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      keyboardHeightRef.current = 0;
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  function onFieldFocus(fieldRef: RefObject<View | null>) {
    focusedFieldRef.current = fieldRef.current;
    if (keyboardHeightRef.current > 0) {
      setTimeout(ensureFocusedFieldVisible, 50);
    }
  }

  // ── Auth handlers ────────────────────────────────────────────────────────

  async function resolveAndGo() {
    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) {
      router.replace("/login");
      return;
    }

    const { data: isSuperAdmin } = await supabase.rpc("is_super_admin", {
      _user_id: user.id,
    });
    if (isSuperAdmin) {
      router.replace("/unsupported-role");
      return;
    }

    const { data: memberships } = await supabase
      .from("tenant_memberships")
      .select("tenant_id, status")
      .eq("user_id", user.id)
      .eq("status", "ACTIVE")
      .limit(1);

    if (memberships && memberships.length > 0) {
      const tenantId = memberships[0].tenant_id as string;
      const { data: role } = await supabase.rpc("get_user_role", {
        p_user_id: user.id,
        p_tenant_id: tenantId,
      });
      router.replace(destinationForRole((role as AppRole) ?? null));
      return;
    }

    if (user.phone) {
      const normalized = user.phone.startsWith("+")
        ? user.phone
        : `+${user.phone}`;
      const { data: guardianRows } = await supabase
        .from("guardians")
        .select("id")
        .eq("phone", normalized)
        .limit(1);
      if (guardianRows && guardianRows.length > 0) {
        router.replace("/(parent)");
        return;
      }
    }

    router.replace("/login");
  }

  async function onEmailSignIn() {
    setBusy(true);
    setError(null);
    try {
      const { error: signErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signErr) {
        setError(signErr.message);
        return;
      }
      await resolveAndGo();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  }

  async function onForgotPassword() {
    if (!email.trim()) {
      setError(t("auth.enterEmailFirst"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
      );
      if (resetErr) {
        setError(resetErr.message);
      } else {
        setError(null);
        // Surface success via the error slot styled differently downstream
        setError(t("auth.forgotPasswordSent"));
      }
    } catch {
      setError(t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  }

  async function onSendOtp() {
    setBusy(true);
    setError(null);
    try {
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        phone: phone.trim(),
      });
      if (otpErr) {
        setError(otpErr.message);
        return;
      }
      setOtpSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  }

  async function onVerifyOtp() {
    setBusy(true);
    setError(null);
    try {
      const { error: verifyErr } = await supabase.auth.verifyOtp({
        phone: phone.trim(),
        token: otp.trim(),
        type: "sms",
      });
      if (verifyErr) {
        setError(verifyErr.message);
        return;
      }
      await resolveAndGo();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.errorGeneric"));
    } finally {
      setBusy(false);
    }
  }

  const keyboardOpen = keyboardHeight > 0;

  // Bottom padding inside card — accounts for home indicator
  const cardBottomPad = Math.max(insets.bottom, 16) + 16;

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <SafeAreaView
      className="flex-1 bg-background"
      edges={["top", "left", "right"]}
    >
      {/* Decorative background — blobs + dot grid */}
      <LoginBackground />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          onScroll={(e) => {
            scrollYRef.current = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
        >
          {/* ── Logo zone ── */}
          {keyboardOpen ? (
            /* Collapsed: tiny mark when keyboard is up */
            <View
              style={{
                paddingHorizontal: 24,
                paddingTop: 12,
                paddingBottom: 8,
                alignItems: "flex-start",
              }}
            >
              <BrandLockup variant="mark" height={26} />
            </View>
          ) : (
            /* Full lockup centered above card */
            <View
              style={{
                flex: 1,
                minHeight: 200,
                alignItems: "center",
                justifyContent: "center",
                paddingVertical: 24,
              }}
            >
              <BrandLockup variant="lockup" height={40} />
              <Text
                style={{
                  marginTop: 10,
                  fontSize: 13,
                  color: colors.mutedForeground,
                  letterSpacing: 0.3,
                }}
              >
                {t("auth.tagline")}
              </Text>
            </View>
          )}

          {/* ── White card ── */}
          <View
            style={{
              backgroundColor: colors.card,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              paddingHorizontal: 24,
              paddingTop: 28,
              paddingBottom: cardBottomPad,
              shadowColor: "#000",
              shadowOffset: { width: 0, height: -3 },
              shadowOpacity: 0.06,
              shadowRadius: 14,
              elevation: 8,
            }}
          >
            {/* Welcome heading */}
            <Text
              style={{
                fontSize: 22,
                fontWeight: "700",
                color: colors.foreground,
                marginBottom: 4,
              }}
            >
              {t("auth.welcomeBack")}
            </Text>
            <Text
              style={{
                fontSize: 13,
                color: colors.mutedForeground,
                marginBottom: 22,
                lineHeight: 18,
              }}
            >
              {t("auth.welcomeSubtitle")}
            </Text>

            {/* Env missing warning */}
            {envMissing ? (
              <View
                style={{
                  marginBottom: 16,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: "rgba(180,83,9,0.2)",
                  backgroundColor: "rgba(180,83,9,0.08)",
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                }}
              >
                <Text style={{ fontSize: 12, color: "#B45309" }}>
                  {t("auth.missingEnv")}
                </Text>
              </View>
            ) : null}

            {/* ── Mode tabs (Mobile | Email) ── */}
            <View
              style={{
                flexDirection: "row",
                backgroundColor: "#F0F3F3",
                borderRadius: 100,
                padding: 4,
                marginBottom: 24,
              }}
            >
              {/* Mobile tab */}
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === "phone" }}
                style={({ pressed }) => ({
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  borderRadius: 100,
                  paddingVertical: 10,
                  backgroundColor:
                    mode === "phone" ? colors.primary : "transparent",
                  opacity: pressed ? 0.85 : 1,
                })}
                onPress={() => {
                  setMode("phone");
                  setError(null);
                }}
              >
                <Phone
                  size={13}
                  color={
                    mode === "phone" ? "#FFFFFF" : colors.mutedForeground
                  }
                  strokeWidth={2.2}
                />
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: "600",
                    color:
                      mode === "phone" ? "#FFFFFF" : colors.mutedForeground,
                  }}
                >
                  {t("auth.phoneTab")}
                </Text>
              </Pressable>

              {/* Email tab */}
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === "email" }}
                style={({ pressed }) => ({
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                  borderRadius: 100,
                  paddingVertical: 10,
                  backgroundColor:
                    mode === "email" ? colors.primary : "transparent",
                  opacity: pressed ? 0.85 : 1,
                })}
                onPress={() => {
                  setMode("email");
                  setError(null);
                }}
              >
                <Mail
                  size={13}
                  color={
                    mode === "email" ? "#FFFFFF" : colors.mutedForeground
                  }
                  strokeWidth={2.2}
                />
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: "600",
                    color:
                      mode === "email" ? "#FFFFFF" : colors.mutedForeground,
                  }}
                >
                  {t("auth.emailTab")}
                </Text>
              </Pressable>
            </View>

            {/* ── Phone / OTP mode ── */}
            {mode === "phone" ? (
              <View style={{ gap: 12 }}>
                <View>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "500",
                      color: colors.mutedForeground,
                      marginBottom: 6,
                    }}
                  >
                    {t("auth.phonePlaceholder")}
                  </Text>
                  <IconInput
                    fieldRef={phoneFieldRef}
                    icon={
                      <Phone
                        size={17}
                        color={colors.mutedForeground}
                        strokeWidth={1.8}
                      />
                    }
                    value={phone}
                    onChangeText={setPhone}
                    placeholder="+91 98765 43210"
                    keyboardType="phone-pad"
                    editable={!otpSent}
                    onFocus={() => onFieldFocus(phoneFieldRef)}
                    accessibilityLabel={t("auth.phonePlaceholder")}
                  />
                </View>

                {otpSent ? (
                  <View>
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "500",
                        color: colors.mutedForeground,
                        marginBottom: 6,
                      }}
                    >
                      {t("auth.otpLabel")}
                    </Text>
                    <IconInput
                      fieldRef={otpFieldRef}
                      icon={
                        <KeyRound
                          size={17}
                          color={colors.mutedForeground}
                          strokeWidth={1.8}
                        />
                      }
                      value={otp}
                      onChangeText={setOtp}
                      placeholder="• • • • • •"
                      keyboardType="number-pad"
                      maxLength={6}
                      onFocus={() => onFieldFocus(otpFieldRef)}
                      accessibilityLabel={t("auth.otpLabel")}
                    />
                    <Pressable
                      style={{ marginTop: 6, alignSelf: "flex-end" }}
                      onPress={() => {
                        setOtpSent(false);
                        setOtp("");
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          color: colors.primary,
                          fontWeight: "500",
                        }}
                      >
                        {t("auth.changePhone")}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}

                <View style={{ marginTop: 4 }}>
                  <GradientButton
                    label={otpSent ? t("auth.verifyOtp") : t("auth.sendOtp")}
                    onPress={() =>
                      void (otpSent ? onVerifyOtp() : onSendOtp())
                    }
                    isLoading={busy}
                    width={btnWidth}
                  />
                </View>
              </View>
            ) : null}

            {/* ── Email / password mode ── */}
            {mode === "email" ? (
              <View style={{ gap: 12 }}>
                <View>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "500",
                      color: colors.mutedForeground,
                      marginBottom: 6,
                    }}
                  >
                    {t("auth.emailLabel")}
                  </Text>
                  <IconInput
                    fieldRef={emailFieldRef}
                    icon={
                      <Mail
                        size={17}
                        color={colors.mutedForeground}
                        strokeWidth={1.8}
                      />
                    }
                    value={email}
                    onChangeText={setEmail}
                    placeholder="you@example.com"
                    keyboardType="email-address"
                    autoComplete="email"
                    onFocus={() => onFieldFocus(emailFieldRef)}
                    accessibilityLabel={t("auth.emailLabel")}
                  />
                </View>

                <View>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "500",
                      color: colors.mutedForeground,
                      marginBottom: 6,
                    }}
                  >
                    {t("auth.passwordLabel")}
                  </Text>
                  <IconInput
                    fieldRef={passwordFieldRef}
                    icon={
                      <Lock
                        size={17}
                        color={colors.mutedForeground}
                        strokeWidth={1.8}
                      />
                    }
                    rightSlot={
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={
                          showPassword
                            ? t("auth.hidePassword")
                            : t("auth.showPassword")
                        }
                        style={{
                          padding: 12,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                        hitSlop={8}
                        onPress={() => setShowPassword((v) => !v)}
                      >
                        {showPassword ? (
                          <EyeOff
                            size={18}
                            color={colors.mutedForeground}
                            strokeWidth={1.8}
                          />
                        ) : (
                          <Eye
                            size={18}
                            color={colors.mutedForeground}
                            strokeWidth={1.8}
                          />
                        )}
                      </Pressable>
                    }
                    value={password}
                    onChangeText={setPassword}
                    placeholder="••••••••"
                    secureTextEntry={!showPassword}
                    autoComplete="current-password"
                    onFocus={() => onFieldFocus(passwordFieldRef)}
                    accessibilityLabel={t("auth.passwordLabel")}
                  />
                </View>

                {/* Forgot password link */}
                <Pressable
                  accessibilityRole="button"
                  style={{ alignSelf: "flex-end", marginTop: -4 }}
                  onPress={() => void onForgotPassword()}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      color: colors.primary,
                      fontWeight: "500",
                    }}
                  >
                    {t("auth.forgotPassword")}
                  </Text>
                </Pressable>

                <View style={{ marginTop: 4 }}>
                  <GradientButton
                    label={t("auth.signIn")}
                    onPress={() => void onEmailSignIn()}
                    isLoading={busy}
                    width={btnWidth}
                  />
                </View>
              </View>
            ) : null}

            {/* Error / feedback message */}
            {error ? (
              <View
                style={{
                  marginTop: 14,
                  borderRadius: 10,
                  backgroundColor: "rgba(220,38,38,0.08)",
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                }}
              >
                <Text
                  style={{ fontSize: 12, color: colors.destructive }}
                  accessibilityRole="alert"
                >
                  {error}
                </Text>
              </View>
            ) : null}

            {/* ── Terms footer ── */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 8,
                marginTop: 24,
              }}
            >
              <ShieldCheck
                size={13}
                color={colors.mutedForeground}
                strokeWidth={1.8}
                style={{ marginTop: 1 }}
              />
              <Text
                style={{
                  flex: 1,
                  fontSize: 11,
                  color: colors.mutedForeground,
                  lineHeight: 16,
                }}
              >
                {t("auth.termsPrefix")}{" "}
                <Text style={{ color: colors.primary }}>
                  {t("auth.termsService")}
                </Text>{" "}
                {t("auth.termsAnd")}{" "}
                <Text style={{ color: colors.primary }}>
                  {t("auth.privacyPolicy")}
                </Text>
                .
              </Text>
            </View>
          </View>
          {/* end card */}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
