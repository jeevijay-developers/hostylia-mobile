/**
 * Change password (`/change-password`, root Stack), shared by every role and
 * opened from the Profile & Settings sheet and the student Profile
 * (Security). Web ChangePasswordForm:
 *
 * - Validation is `changePasswordSchema` (src/schemas/auth.ts, same rules as
 *   web): current password entered, new one 8–128 characters, confirmation
 *   matches, new one differs from the current one. Errors show under the
 *   field; a live checklist shows the same rules while typing, and a strength
 *   hint (advice only, never blocks) nudges towards a longer mixed password.
 * - The current password is re-verified by signing in with the account's
 *   email, then the new one is set (`auth.updateUser`).
 * - An account without an email (mobile OTP sign-in) has no password to
 *   change: web refuses it ("Could not verify your account"), so this screen
 *   explains that instead of showing a form.
 */
import { useMutation, useQuery } from "@tanstack/react-query";
import { Redirect, Stack } from "expo-router";
import { Check, Circle, Eye, EyeOff, KeyRound, Smartphone, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { KeyboardAwareField, KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import {
  ScreenView,
  AmbientGround,
  Button,
  Card,
  EmptyState,
  IconWell,
  SkeletonCard,
  Text,
  TextInputField,
  TonePill,
  useNotify,
  useScreenBottomPadding,
} from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { useInlineScreenOptions, useSharedScreenOptions } from "@/features/shell/header";
import { useRootOverlay } from "@/features/shell/root-overlay";
import { useReleaseSplash } from "@/lib/splash";
import { supabase } from "@/lib/supabase";
import { changePasswordSchema } from "@/schemas/auth";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { useCSSColor, useToneColors } from "@/theme/use-theme-colors";

type FieldName = "currentPassword" | "password" | "confirmPassword";

/** Advice only: length and character variety (never blocks a valid password). */
type Strength = "weak" | "fair" | "strong";
function passwordStrength(value: string): Strength {
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(value)).length;
  if (value.length >= 12 && classes >= 3) return "strong";
  if (value.length >= 8 && classes >= 2) return "fair";
  return "weak";
}
const STRENGTH_VISUAL: Readonly<Record<Strength, { tone: StatusTone; icon: LucideIcon }>> = {
  weak: { tone: "danger", icon: Circle },
  fair: { tone: "warning", icon: Circle },
  strong: { tone: "success", icon: Check },
};

class PasswordChangeError extends Error {
  constructor(
    readonly messageKey: string,
    readonly fieldErrors: Partial<Record<FieldName, string>> = {},
  ) {
    super(messageKey);
    this.name = "PasswordChangeError";
  }
}

function PasswordField({
  name,
  label,
  value,
  onChangeText,
  errorMessage,
  isDisabled,
}: {
  name: FieldName;
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  errorMessage: string | null;
  isDisabled: boolean;
}) {
  const { t } = useTranslation();
  const muted = useCSSColor("mutedForeground");
  const [isVisible, setVisible] = useState(false);
  const isCurrent = name === "currentPassword";
  return (
    <KeyboardAwareField>
      {({ onFocus }) => (
        <TextInputField
          label={label}
          value={value}
          onChangeText={onChangeText}
          onFocus={onFocus}
          secureTextEntry={!isVisible}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={isCurrent ? "current-password" : "new-password"}
          textContentType={isCurrent ? "password" : "newPassword"}
          maxLength={128}
          errorMessage={errorMessage}
          isRequired
          isDisabled={isDisabled}
          trailing={
            <Pressable
              onPress={() => setVisible((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel={t(isVisible ? "password.hide" : "password.show")}
              hitSlop={8}
              className="items-center justify-center active:opacity-70"
              style={{ width: 44, height: 44 }}
            >
              {isVisible ? (
                <EyeOff size={20} color={muted} strokeWidth={2} />
              ) : (
                <Eye size={20} color={muted} strokeWidth={2} />
              )}
            </Pressable>
          }
        />
      )}
    </KeyboardAwareField>
  );
}

function RuleRow({ label, isMet }: { label: string; isMet: boolean }) {
  const { t } = useTranslation();
  const met = useToneColors("success").fg;
  const muted = useCSSColor("mutedForeground");
  return (
    <View
      className="flex-row items-center gap-2"
      accessible
      accessibilityLabel={`${label}, ${t(isMet ? "password.rules.met" : "password.rules.notMet")}`}
    >
      {isMet ? <Check size={16} color={met} strokeWidth={2.4} /> : <Circle size={16} color={muted} strokeWidth={2} />}
      <Text variant="footnote" className={isMet ? toneSpecs.success.className.text : "text-muted-foreground"}>
        {label}
      </Text>
    </View>
  );
}

function ChangePasswordScreen() {
  const { t } = useTranslation();
  useReleaseSplash();
  const notify = useNotify();
  const headerOptions = useSharedScreenOptions(useInlineScreenOptions());
  const bottomPadding = useScreenBottomPadding("safe");
  const { userId } = useWorkspace();
  const overlay = useRootOverlay();
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});

  const account = useQuery({
    queryKey: [null, userId, "auth-account-email"],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw new Error(error.message);
      return { email: data.user.email || null };
    },
  });

  const changePassword = useMutation({
    mutationFn: async () => {
      const parsed = changePasswordSchema.safeParse({ currentPassword, password, confirmPassword });
      if (!parsed.success) {
        const fieldErrors: Partial<Record<FieldName, string>> = {};
        for (const issue of parsed.error.issues) {
          const key = issue.path[0];
          if ((key === "currentPassword" || key === "password" || key === "confirmPassword") && !fieldErrors[key]) {
            fieldErrors[key] = issue.message;
          }
        }
        throw new PasswordChangeError("password.errors.fixFields", fieldErrors);
      }
      const { data, error: userErr } = await supabase.auth.getUser();
      const email = data.user?.email;
      if (userErr || !email) throw new PasswordChangeError("password.errors.cannotVerify");
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email,
        password: parsed.data.currentPassword,
      });
      if (signInErr) {
        throw new PasswordChangeError("password.errors.currentIncorrect", {
          currentPassword: "password.errors.currentIncorrect",
        });
      }
      const { error: updateErr } = await supabase.auth.updateUser({ password: parsed.data.password });
      if (updateErr) {
        throw new PasswordChangeError(
          /same|different/i.test(updateErr.message) ? "password.errors.sameAsCurrent" : "password.errors.updateFailed",
        );
      }
    },
    onMutate: () => setErrors({}),
    onSuccess: () => {
      setCurrentPassword("");
      setPassword("");
      setConfirmPassword("");
      notify.success(t("password.updated"), t("password.updatedMessage"));
      overlay.exit();
    },
    onError: (error) => {
      if (error instanceof PasswordChangeError) {
        setErrors(error.fieldErrors);
        notify.error(t(error.messageKey));
      } else {
        notify.error(t("password.errors.updateFailed"));
      }
    },
  });

  const isBusy = changePassword.isPending;
  const clear = (name: FieldName) => setErrors((prev) => ({ ...prev, [name]: undefined }));
  const errorText = (name: FieldName) => {
    const key = errors[name];
    return key ? t(key) : null;
  };
  const strength = passwordStrength(password);
  const strengthVisual = STRENGTH_VISUAL[strength];

  let body;
  if (account.isLoading) {
    body = (
      <View accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
        <SkeletonCard lines={4} />
      </View>
    );
  } else if (account.data && !account.data.email) {
    body = (
      <Card>
        <EmptyState
          icon={Smartphone}
          tone="info"
          title={t("password.otpOnlyTitle")}
          description={t("password.otpOnlyBody")}
          isCompact
        />
      </Card>
    );
  } else {
    body = (
      <>
        <Card className="gap-4">
          <View className="flex-row items-start gap-3">
            <IconWell icon={KeyRound} tone="brand" size={36} />
            <View className="min-w-0 flex-1 gap-0.5">
              <Text variant="headline" accessibilityRole="header">
                {t("password.title")}
              </Text>
              <Text variant="footnote" color="muted">
                {t("password.description")}
              </Text>
            </View>
          </View>
          <PasswordField
            name="currentPassword"
            label={t("password.current")}
            value={currentPassword}
            onChangeText={(v) => {
              setCurrentPassword(v);
              clear("currentPassword");
            }}
            errorMessage={errorText("currentPassword")}
            isDisabled={isBusy}
          />
          <PasswordField
            name="password"
            label={t("password.new")}
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              clear("password");
            }}
            errorMessage={errorText("password")}
            isDisabled={isBusy}
          />
          {password ? (
            <View className="flex-row items-center gap-2">
              <Text variant="footnote" color="muted">
                {t("password.strength.label")}
              </Text>
              <TonePill
                tone={strengthVisual.tone}
                icon={strengthVisual.icon}
                label={t(`password.strength.${strength}`)}
                size="sm"
              />
            </View>
          ) : null}
          <PasswordField
            name="confirmPassword"
            label={t("password.confirm")}
            value={confirmPassword}
            onChangeText={(v) => {
              setConfirmPassword(v);
              clear("confirmPassword");
            }}
            errorMessage={errorText("confirmPassword")}
            isDisabled={isBusy}
          />
          <View className="gap-1.5" accessibilityLabel={t("password.rules.title")}>
            <RuleRow label={t("password.rules.length")} isMet={password.length >= 8 && password.length <= 128} />
            <RuleRow
              label={t("password.rules.different")}
              isMet={!!password && !!currentPassword && password !== currentPassword}
            />
            <RuleRow label={t("password.rules.match")} isMet={!!confirmPassword && password === confirmPassword} />
            <Text variant="caption1" color="muted">
              {t("password.strength.hint")}
            </Text>
          </View>
        </Card>
        <Button
          label={t("password.submit")}
          icon={KeyRound}
          size="lg"
          isFullWidth
          isLoading={isBusy}
          isDisabled={!currentPassword || !password || !confirmPassword}
          haptic="impact"
          onPress={() => changePassword.mutate()}
        />
      </>
    );
  }

  if (overlay.redirect) return <Redirect href={overlay.redirect} />;

  return (
    <ScreenView>
      <Stack.Screen
        options={{
          ...headerOptions,
          headerShown: true,
          title: t("account.items.changePassword"),
          headerLeft: overlay.headerLeft,
        }}
      />
      <KeyboardAwareScroll contentContainerStyle={{ padding: 16, paddingBottom: bottomPadding, gap: 16 }}>
        {body}
      </KeyboardAwareScroll>
    </ScreenView>
  );
}

/** Students get the glass look of their shell; staff and parents keep the native one. */
export default function ChangePasswordRoute() {
  const isStudent = useWorkspace().role === "STUDENT";
  return (
    <AmbientGround isOn={isStudent}>
      <ChangePasswordScreen />
    </AmbientGround>
  );
}
