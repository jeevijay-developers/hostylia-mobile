/**
 * Warden Student Edit — update contact + academic fields from mobile.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  KeyboardAwareField,
  KeyboardAwareScroll,
} from "@/components/ui/KeyboardAwareScroll";
import { WardenBackHeader } from "@/components/warden/WardenBackHeader";
import { WardenProfileEditSkeleton } from "@/components/warden/WardenSkeletons";
import { useAppToast } from "@/hooks/use-app-toast";
import { goBackOrReplace } from "@/lib/navigation";
import { useWardenPermissions } from "@/lib/staff-scope";
import { supabase } from "@/lib/supabase";
import { useThemeColors } from "@/theme/use-theme-colors";

type Fields = {
  fullName: string;
  phone: string;
  email: string;
  dateOfBirth: string;
  gender: string;
  academicInstitute: string;
  courseName: string;
  academicYear: string;
  isMinor: boolean;
};

const empty: Fields = {
  fullName: "",
  phone: "",
  email: "",
  dateOfBirth: "",
  gender: "",
  academicInstitute: "",
  courseName: "",
  academicYear: "",
  isMinor: false,
};

function FormField({
  label,
  value,
  onChangeText,
  keyboardType,
  autoCapitalize,
  placeholder,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  keyboardType?: "default" | "email-address" | "phone-pad" | "numbers-and-punctuation";
  autoCapitalize?: "none" | "sentences" | "words";
  placeholder?: string;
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
            placeholder={placeholder ?? label}
            placeholderTextColor={colors.mutedForeground}
            onFocus={onFocus}
            className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
          />
        </View>
      )}
    </KeyboardAwareField>
  );
}

function GenderChips({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const options = [
    { value: "MALE", label: t("warden.studentDetail.genderMale") },
    { value: "FEMALE", label: t("warden.studentDetail.genderFemale") },
    { value: "OTHER", label: t("warden.studentDetail.genderOther") },
  ];
  return (
    <View className="gap-1.5">
      <Text className="text-xs font-medium text-muted-foreground">
        {t("warden.studentDetail.gender")}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {options.map((option) => {
          const active = option.value === value;
          return (
            <Pressable
              key={option.value}
              onPress={() => onChange(active ? "" : option.value)}
              className={`min-h-11 min-w-14 items-center justify-center rounded-full border px-3 ${
                active ? "border-primary bg-primary/10" : "border-border bg-background"
              }`}
            >
              <Text className={`text-xs font-medium ${active ? "text-primary" : "text-foreground"}`}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function WardenStudentEditScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const toast = useAppToast();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ id: string; name?: string }>();
  const studentId = params.id ?? null;
  const permissions = useWardenPermissions();
  const canEdit = permissions.can("students_edit");
  const [form, setForm] = useState<Fields>(empty);

  const studentQ = useQuery({
    queryKey: ["student-detail", studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("students")
        .select(
          "id, full_name, phone, email, date_of_birth, gender, academic_institute, course_name, academic_year, is_minor",
        )
        .eq("id", studentId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    const row = studentQ.data;
    if (!row) return;
    setForm({
      fullName: row.full_name ?? "",
      phone: row.phone ?? "",
      email: row.email ?? "",
      dateOfBirth: row.date_of_birth ?? "",
      gender: row.gender ?? "",
      academicInstitute: row.academic_institute ?? "",
      courseName: row.course_name ?? "",
      academicYear: row.academic_year ?? "",
      isMinor: Boolean(row.is_minor),
    });
  }, [studentQ.data]);

  const setField =
    <K extends keyof Fields>(key: K) =>
    (value: Fields[K]) =>
      setForm((prev) => ({ ...prev, [key]: value }));

  const save = useMutation({
    mutationFn: async () => {
      if (!studentId) throw new Error(t("common.errorGeneric"));
      if (!canEdit) throw new Error(t("warden.studentDetail.editDenied"));
      const name = form.fullName.trim();
      if (name.length < 2) throw new Error(t("warden.studentDetail.nameRequired"));
      if (form.dateOfBirth && !/^\d{4}-\d{2}-\d{2}$/.test(form.dateOfBirth.trim())) {
        throw new Error(t("warden.studentDetail.dobInvalid"));
      }
      const { error } = await supabase
        .from("students")
        .update({
          full_name: name,
          phone: form.phone.trim() || null,
          email: form.email.trim() || null,
          date_of_birth: form.dateOfBirth.trim() || null,
          gender: form.gender || null,
          academic_institute: form.academicInstitute.trim() || null,
          course_name: form.courseName.trim() || null,
          academic_year: form.academicYear.trim() || null,
          is_minor: form.isMinor,
          updated_at: new Date().toISOString(),
        })
        .eq("id", studentId);
      if (error) throw error;
      return name;
    },
    onSuccess: async (name) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["student-detail", studentId] }),
        queryClient.invalidateQueries({ queryKey: ["students-in-property"] }),
      ]);
      toast.show({
        variant: "success",
        label: t("warden.studentDetail.saved"),
      });
      goBackOrReplace("/(warden)/(tabs)/students");
    },
    onError: (error) =>
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description: error instanceof Error ? error.message : t("common.errorGeneric"),
      }),
  });

  if (!canEdit) {
    return (
      <View className="flex-1 bg-background">
        <WardenBackHeader title={t("warden.studentDetail.editTitle")} />
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-center text-sm text-muted-foreground">
            {t("warden.studentDetail.editDenied")}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <WardenBackHeader title={t("warden.studentDetail.editTitle")} />
      {studentQ.isLoading ? (
        <WardenProfileEditSkeleton />
      ) : studentQ.error ? (
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-center text-sm text-destructive">
            {(studentQ.error as Error).message}
          </Text>
        </View>
      ) : (
        <KeyboardAwareScroll contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <View className="gap-4 rounded-2xl border border-border bg-card p-4">
            <Text className="text-base font-semibold text-foreground">
              {t("warden.studentDetail.contact")}
            </Text>
            <FormField
              label={t("warden.studentDetail.fullName")}
              value={form.fullName}
              onChangeText={setField("fullName")}
              autoCapitalize="words"
            />
            <FormField
              label={t("warden.studentDetail.phone")}
              value={form.phone}
              onChangeText={setField("phone")}
              keyboardType="phone-pad"
            />
            <FormField
              label={t("warden.studentDetail.email")}
              value={form.email}
              onChangeText={setField("email")}
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <FormField
              label={t("warden.studentDetail.dateOfBirth")}
              value={form.dateOfBirth}
              onChangeText={setField("dateOfBirth")}
              keyboardType="numbers-and-punctuation"
              placeholder="YYYY-MM-DD"
            />
            <GenderChips value={form.gender} onChange={setField("gender")} />
          </View>

          <View className="mt-4 gap-4 rounded-2xl border border-border bg-card p-4">
            <Text className="text-base font-semibold text-foreground">
              {t("warden.studentDetail.academics")}
            </Text>
            <FormField
              label={t("warden.studentDetail.institute")}
              value={form.academicInstitute}
              onChangeText={setField("academicInstitute")}
              autoCapitalize="words"
            />
            <FormField
              label={t("warden.studentDetail.course")}
              value={form.courseName}
              onChangeText={setField("courseName")}
              autoCapitalize="words"
            />
            <FormField
              label={t("warden.studentDetail.academicYear")}
              value={form.academicYear}
              onChangeText={setField("academicYear")}
            />
            <Pressable
              onPress={() => setForm((prev) => ({ ...prev, isMinor: !prev.isMinor }))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: form.isMinor }}
              className="min-h-11 flex-row items-center justify-between rounded-xl border border-border bg-background px-3"
            >
              <Text className="text-sm text-foreground">{t("warden.studentDetail.minor")}</Text>
              <View
                className={`h-6 w-11 justify-center rounded-full px-0.5 ${
                  form.isMinor ? "bg-primary" : "bg-muted"
                }`}
              >
                <View
                  className={`h-5 w-5 rounded-full bg-white ${form.isMinor ? "self-end" : "self-start"}`}
                />
              </View>
            </Pressable>
          </View>

          <Pressable
            onPress={() => save.mutate()}
            disabled={save.isPending}
            className="mt-5 min-h-12 items-center justify-center rounded-xl bg-primary"
          >
            {save.isPending ? (
              <ActivityIndicator color={colors.primaryForeground} />
            ) : (
              <Text className="text-sm font-semibold text-primary-foreground">
                {t("common.save")}
              </Text>
            )}
          </Pressable>
        </KeyboardAwareScroll>
      )}
    </View>
  );
}
