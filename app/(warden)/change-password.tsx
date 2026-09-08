import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  KeyboardAwareField,
  KeyboardAwareScroll,
} from "@/components/ui/KeyboardAwareScroll";
import { WardenBackHeader } from "@/components/warden/WardenBackHeader";
import { useAppToast } from "@/hooks/use-app-toast";
import { goBackOrReplace } from "@/lib/navigation";
import { supabase } from "@/lib/supabase";
import { useThemeColors } from "@/theme/use-theme-colors";

function PasswordField({
  label,
  value,
  onChangeText,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
}) {
  const colors = useThemeColors();
  return (
    <KeyboardAwareField>
      {({ onFocus }) => (
        <View className="gap-1.5">
          <Text className="text-xs font-medium text-muted-foreground">{label}</Text>
          <TextInput
            value={value}
            onChangeText={onChangeText}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={label}
            placeholderTextColor={colors.mutedForeground}
            onFocus={onFocus}
            className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
          />
        </View>
      )}
    </KeyboardAwareField>
  );
}

export default function WardenChangePasswordScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const toast = useAppToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const changePassword = useMutation({
    mutationFn: async () => {
      if (password.length < 8) throw new Error(t("warden.password.minLength"));
      if (password !== confirmPassword) throw new Error(t("warden.password.mismatch"));

      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !data.session) throw new Error(t("warden.profile.notAuthenticated"));
      const email = data.session.user.email;
      if (email) {
        if (!currentPassword) throw new Error(t("warden.password.currentRequired"));
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password: currentPassword,
        });
        if (signInError) throw new Error(t("warden.password.currentIncorrect"));
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.show({
        variant: "success",
        label: t("warden.password.updated"),
        description: t("warden.password.updatedMessage"),
      });
      goBackOrReplace("/(warden)/profile");
    },
    onError: (error) =>
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description: error instanceof Error ? error.message : t("common.errorGeneric"),
      }),
  });

  return (
    <View className="flex-1 bg-background">
      <WardenBackHeader title={t("warden.profile.changePassword")} />
      <KeyboardAwareScroll contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View className="gap-4 rounded-2xl border border-border bg-card p-4">
          <Text className="text-sm text-muted-foreground">{t("warden.password.description")}</Text>
          <PasswordField
            label={t("warden.password.current")}
            value={currentPassword}
            onChangeText={setCurrentPassword}
          />
          <PasswordField
            label={t("warden.password.new")}
            value={password}
            onChangeText={setPassword}
          />
          <PasswordField
            label={t("warden.password.confirm")}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
          />
        </View>
        <Pressable
          onPress={() => changePassword.mutate()}
          disabled={changePassword.isPending || !password || !confirmPassword}
          className="mt-4 min-h-11 items-center justify-center rounded-xl bg-primary"
          style={{
            opacity: changePassword.isPending || !password || !confirmPassword ? 0.55 : 1,
          }}
        >
          {changePassword.isPending ? (
            <ActivityIndicator color={colors.primaryForeground} />
          ) : (
            <Text className="text-sm font-semibold text-primary-foreground">
              {t("warden.profile.changePassword")}
            </Text>
          )}
        </Pressable>
      </KeyboardAwareScroll>
    </View>
  );
}
