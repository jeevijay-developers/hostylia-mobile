import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  KeyboardAwareField,
  KeyboardAwareScroll,
} from "@/components/ui/KeyboardAwareScroll";
import { WardenBackHeader } from "@/components/warden/WardenBackHeader";
import { WardenProfileEditSkeleton } from "@/components/warden/WardenSkeletons";
import { useAppToast } from "@/hooks/use-app-toast";
import { goBackOrReplace } from "@/lib/navigation";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";
import { useThemeColors } from "@/theme/use-theme-colors";

type Fields = {
  fullName: string;
  phone: string;
  email: string;
  emergencyName: string;
  emergencyNumber: string;
  alternatePhone: string;
  dob: string;
  gender: string;
  bloodGroup: string;
  line1: string;
  city: string;
  state: string;
  pincode: string;
};

const empty: Fields = {
  fullName: "",
  phone: "",
  email: "",
  emergencyName: "",
  emergencyNumber: "",
  alternatePhone: "",
  dob: "",
  gender: "",
  bloodGroup: "",
  line1: "",
  city: "",
  state: "",
  pincode: "",
};

function FormField({
  label,
  value,
  onChangeText,
  keyboardType,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  keyboardType?: "default" | "email-address" | "phone-pad" | "numeric";
  autoCapitalize?: "none" | "sentences" | "words";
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
            keyboardType={keyboardType}
            autoCapitalize={autoCapitalize}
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

function Chips({
  values,
  value,
  onChange,
}: {
  values: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {values.map((item) => {
        const active = item === value;
        return (
          <Pressable
            key={item}
            onPress={() => onChange(active ? "" : item)}
            className={`min-h-11 min-w-14 items-center justify-center rounded-full border px-3 ${
              active ? "border-primary bg-primary/10" : "border-border bg-background"
            }`}
          >
            <Text className={`text-xs font-medium ${active ? "text-primary" : "text-foreground"}`}>
              {item}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function WardenProfileEditScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const toast = useAppToast();
  const queryClient = useQueryClient();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const [form, setForm] = useState(empty);
  const set = (key: keyof Fields) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const profileQ = useQuery({
    queryKey: ["warden-profile", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", userId!).single();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    const profile = profileQ.data;
    if (!profile) return;
    const address = (profile.address ?? {}) as Partial<
      Record<"line1" | "city" | "state" | "pincode", string>
    >;
    setForm({
      fullName: profile.full_name ?? "",
      phone: profile.phone ?? "",
      email: profile.email ?? "",
      emergencyName: profile.emergency_contact_name ?? "",
      emergencyNumber: profile.emergency_contact_number ?? "",
      alternatePhone: profile.alternate_phone ?? "",
      dob: profile.date_of_birth ?? "",
      gender: profile.gender ?? "",
      bloodGroup: profile.blood_group ?? "",
      line1: address.line1 ?? "",
      city: address.city ?? "",
      state: address.state ?? "",
      pincode: address.pincode ?? "",
    });
  }, [profileQ.data]);

  const save = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error(t("warden.profile.notAuthenticated"));
      if (form.fullName.trim().length < 2) throw new Error(t("warden.profile.nameMin"));
      const address = {
        line1: form.line1.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        pincode: form.pincode.trim(),
      };
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: form.fullName.trim(),
          phone: form.phone.trim() || null,
          email: form.email.trim() || null,
          emergency_contact_name: form.emergencyName.trim() || null,
          emergency_contact_number: form.emergencyNumber.trim() || null,
          alternate_phone: form.alternatePhone.trim() || null,
          date_of_birth: form.dob.trim() || null,
          gender: form.gender || null,
          blood_group: form.bloodGroup || null,
          address: Object.values(address).some(Boolean) ? address : null,
        })
        .eq("id", userId);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["warden-profile", userId] });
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
      <WardenBackHeader title={t("warden.profile.edit")} />
      {profileQ.isLoading ? (
        <WardenProfileEditSkeleton />
      ) : (
        <KeyboardAwareScroll contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <View className="gap-4 rounded-2xl border border-border bg-card p-4">
            <FormField
              label={t("warden.profile.fullName")}
              value={form.fullName}
              onChangeText={set("fullName")}
              autoCapitalize="words"
            />
            <FormField
              label={t("warden.profile.phone")}
              value={form.phone}
              onChangeText={set("phone")}
              keyboardType="phone-pad"
            />
            <FormField
              label={t("warden.profile.email")}
              value={form.email}
              onChangeText={set("email")}
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <FormField
              label={t("warden.profile.emergencyName")}
              value={form.emergencyName}
              onChangeText={set("emergencyName")}
              autoCapitalize="words"
            />
            <FormField
              label={t("warden.profile.emergencyNumber")}
              value={form.emergencyNumber}
              onChangeText={set("emergencyNumber")}
              keyboardType="phone-pad"
            />
            <FormField
              label={t("warden.profile.alternatePhone")}
              value={form.alternatePhone}
              onChangeText={set("alternatePhone")}
              keyboardType="phone-pad"
            />
            <FormField
              label={t("warden.profile.dobHint")}
              value={form.dob}
              onChangeText={set("dob")}
              autoCapitalize="none"
            />
            <View className="gap-2">
              <Text className="text-xs font-medium text-muted-foreground">
                {t("warden.profile.gender")}
              </Text>
              <Chips values={["MALE", "FEMALE", "OTHER"]} value={form.gender} onChange={set("gender")} />
            </View>
            <View className="gap-2">
              <Text className="text-xs font-medium text-muted-foreground">
                {t("warden.profile.bloodGroup")}
              </Text>
              <Chips
                values={["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]}
                value={form.bloodGroup}
                onChange={set("bloodGroup")}
              />
            </View>
            <FormField
              label={t("warden.profile.addressLine")}
              value={form.line1}
              onChangeText={set("line1")}
            />
            <FormField label={t("warden.profile.city")} value={form.city} onChangeText={set("city")} />
            <FormField label={t("warden.profile.state")} value={form.state} onChangeText={set("state")} />
            <FormField
              label={t("warden.profile.pincode")}
              value={form.pincode}
              onChangeText={set("pincode")}
              keyboardType="numeric"
            />
          </View>
          <Pressable
            onPress={() => save.mutate()}
            disabled={save.isPending}
            className="mt-4 min-h-11 items-center justify-center rounded-xl bg-primary px-4"
          >
            {save.isPending ? (
              <ActivityIndicator color={colors.primaryForeground} />
            ) : (
              <Text className="text-sm font-semibold text-primary-foreground">
                {t("warden.profile.saveChanges")}
              </Text>
            )}
          </Pressable>
        </KeyboardAwareScroll>
      )}
    </View>
  );
}
