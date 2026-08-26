/**
 * Student Mess — today's PUBLISHED menus + star-rating feedback.
 * Feedback is gated behind KYC (same as web).
 */
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Star } from "lucide-react-native";

import { supabase } from "@/lib/supabase";
import {
  useStudentSelf,
  useMessMenusToday,
  useMyMessFeedback,
  useKycComplete,
} from "@/lib/student-queries";
import { StudentScreenHeader } from "@/components/student/StudentScreenHeader";
import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import { useThemeColors } from "@/theme/use-theme-colors";

// ---------------------------------------------------------------------------
// Star rating row
// ---------------------------------------------------------------------------

function StarRating({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          accessibilityRole="button"
          accessibilityLabel={`${n} star`}
          onPress={() => onChange(n)}
        >
          <Star
            size={24}
            color={n <= value ? "#f59e0b" : colors.border}
            fill={n <= value ? "#f59e0b" : "transparent"}
            strokeWidth={1.8}
          />
        </Pressable>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Menu card with optional feedback form
// ---------------------------------------------------------------------------

interface MenuItem {
  item_name: string;
  display_order: number | null;
}

interface MessMenu {
  id: string;
  meal: string;
  title: string | null;
  status: string;
  mess_menu_items: MenuItem[];
}

interface MenuCardProps {
  menu: MessMenu;
  submittedRating: number | undefined;
  student: { id: string; tenant_id: string; property_id: string } | null | undefined;
  kycComplete: boolean;
  onSubmitted: () => void;
}

function MenuCard({ menu, submittedRating, student, kycComplete, onSubmitted }: MenuCardProps) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");

  const submit = useMutation({
    mutationFn: async () => {
      if (!student) throw new Error("Student profile missing");
      const { error } = await supabase.from("mess_feedback").insert({
        tenant_id: student.tenant_id,
        property_id: student.property_id,
        mess_menu_id: menu.id,
        student_id: student.id,
        rating,
        comment: comment.trim() || null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      setComment("");
      onSubmitted();
    },
  });

  const items = (menu.mess_menu_items ?? [])
    .slice()
    .sort((a, b) => (a.display_order ?? 99) - (b.display_order ?? 99));

  return (
    <View className="mx-4 mb-4 rounded-2xl border border-border bg-card overflow-hidden">
      {/* Meal header */}
      <View className="flex-row items-center justify-between px-4 pt-4 pb-3 border-b border-border">
        <View className="flex-1">
          <Text className="text-sm font-semibold text-foreground">
            {menu.meal}{menu.title ? ` — ${menu.title}` : ""}
          </Text>
          {items.length > 0 ? (
            <Text className="text-xs text-muted-foreground mt-1" numberOfLines={2}>
              {items.map((i) => i.item_name).join(", ")}
            </Text>
          ) : null}
        </View>
        {submittedRating !== undefined ? (
          <View className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5">
            <Text className="text-xs font-medium text-amber-700">
              {t("student.messRated", { rating: submittedRating })}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Feedback form — shown only when not yet rated */}
      {submittedRating === undefined ? (
        <View className="p-4 gap-3">
          <Text className="text-xs font-medium text-muted-foreground">{t("student.messRate")}</Text>
          <StarRating value={rating} onChange={setRating} />
          <TextInput
            className="rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground min-h-16"
            placeholder={t("student.messComment")}
            placeholderTextColor={colors.mutedForeground}
            value={comment}
            onChangeText={setComment}
            multiline
            maxLength={500}
            textAlignVertical="top"
          />

          {!kycComplete ? (
            <View className="rounded-xl border border-destructive/20 bg-destructive/5 p-3">
              <Text className="text-xs text-destructive">{t("student.kycBannerTitle")} — {t("student.kycBannerDesc")}</Text>
            </View>
          ) : null}

          {submit.isError ? (
            <Text className="text-xs text-destructive">
              {submit.error instanceof Error ? submit.error.message : "Failed to submit."}
            </Text>
          ) : null}

          <Pressable
            accessibilityRole="button"
            className={`rounded-xl py-3 items-center ${
              kycComplete && !submit.isPending ? "bg-primary active:opacity-80" : "bg-muted"
            }`}
            disabled={!kycComplete || submit.isPending}
            onPress={() => submit.mutate()}
          >
            {submit.isPending ? (
              <ActivityIndicator size="small" color={colors.primaryForeground} />
            ) : (
              <Text className={`text-sm font-semibold ${kycComplete ? "text-primary-foreground" : "text-muted-foreground"}`}>
                {submit.isPending ? t("student.messSubmitting") : t("student.messSubmitFeedback")}
              </Text>
            )}
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

export default function StudentMessScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const tabBarInset = useStudentTabBarInset();
  const qc = useQueryClient();
  const student = useStudentSelf();
  const s = student.data;
  const studentId = s?.id ?? null;
  const propertyId = s?.property_id ?? null;

  const menus = useMessMenusToday(propertyId);
  const feedbackMap = useMyMessFeedback(studentId);
  const { complete: kycComplete } = useKycComplete(studentId);

  if (student.isLoading || menus.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  const menuList = menus.data ?? [];

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: tabBarInset }}
      showsVerticalScrollIndicator={false}
    >
      <StudentScreenHeader
        title={t("student.messTitle")}
        subtitle={t("student.messDesc")}
      />

      {menuList.length === 0 ? (
        <View className="mx-4 rounded-2xl border border-border bg-card p-10 items-center">
          <Text className="text-sm text-muted-foreground text-center">{t("student.messEmpty")}</Text>
        </View>
      ) : (
        menuList.map((m) => (
          <MenuCard
            key={m.id}
            menu={m as MessMenu}
            submittedRating={feedbackMap.data?.get(m.id)}
            student={s ?? null}
            kycComplete={kycComplete}
            onSubmitted={() => {
              void qc.invalidateQueries({ queryKey: ["my-mess-feedback"] });
            }}
          />
        ))
      )}
    </ScrollView>
  );
}
