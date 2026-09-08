import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { ChevronLeft, ChevronRight, Clock, Trash2 } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import {
  KeyboardAwareField,
  KeyboardAwareScroll,
} from "@/components/ui/KeyboardAwareScroll";
import { TimePickerSheet, displayTimeLabel } from "@/components/ui/TimePickerSheet";
import { WardenBackHeader } from "@/components/warden/WardenBackHeader";
import { useAppToast } from "@/hooks/use-app-toast";
import { useMessMenusForDate, useStudentsInProperty, type MessMenuRow } from "@/lib/ops";
import { useMyStaffProperty, useWardenPermissions } from "@/lib/staff-scope";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";
import { WardenMessScreenSkeleton } from "@/components/warden/WardenSkeletons";
import { useThemeColors } from "@/theme/use-theme-colors";

const MEALS = ["BREAKFAST", "LUNCH", "SNACKS", "DINNER"] as const;
type Meal = (typeof MEALS)[number];
type Feedback = { mess_menu_id: string; rating: number };

function dateString(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDays(value: string, amount: number) {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + amount);
  return dateString(date);
}

function MenuCard({
  menu,
  tenantId,
  userId,
  activeStudents,
  ratings,
  editable,
}: {
  menu: MessMenuRow;
  tenantId: string | null;
  userId: string | null;
  activeStudents: number;
  ratings: number[];
  editable: boolean;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const toast = useAppToast();
  const queryClient = useQueryClient();
  const headcount = menu.mess_headcounts?.[0];
  const [expected, setExpected] = useState(String(headcount?.expected_count ?? activeStudents));
  const [actual, setActual] = useState(headcount?.actual_count == null ? "" : String(headcount.actual_count));

  useEffect(() => {
    setExpected(String(headcount?.expected_count ?? activeStudents));
    setActual(headcount?.actual_count == null ? "" : String(headcount.actual_count));
  }, [headcount?.expected_count, headcount?.actual_count, activeStudents]);

  const saveHeadcount = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error(t("warden.scopeMissing"));
      const { error } = await supabase.from("mess_headcounts").upsert(
        {
          tenant_id: tenantId,
          property_id: menu.property_id,
          mess_menu_id: menu.id,
          expected_count: Math.max(0, Number.parseInt(expected, 10) || 0),
          actual_count: actual.trim() ? Math.max(0, Number.parseInt(actual, 10) || 0) : null,
          recorded_by: userId,
          recorded_at: new Date().toISOString(),
        },
        { onConflict: "mess_menu_id" },
      );
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["mess-menus"] }),
    onError: (error) =>
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description: error instanceof Error ? error.message : t("common.errorGeneric"),
      }),
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("mess_menus").delete().eq("id", menu.id);
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["mess-menus"] }),
    onError: (error) =>
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description: error instanceof Error ? error.message : t("common.errorGeneric"),
      }),
  });

  const average = ratings.length ? (ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(1) : "—";

  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <Text className="text-sm font-semibold text-foreground">
            {menu.meal}{menu.title ? ` — ${menu.title}` : ""}
          </Text>
          <View className="mt-1 flex-row items-center gap-1.5">
            <Clock size={13} color={colors.mutedForeground} />
            <Text className="text-xs text-muted-foreground">
              {menu.serve_time
                ? displayTimeLabel(menu.serve_time.slice(0, 5), t("warden.mess.timeNotSet"))
                : t("warden.mess.timeNotSet")}
            </Text>
          </View>
        </View>
        {editable ? (
          <Pressable
            onPress={() =>
              Alert.alert(t("warden.mess.deleteTitle"), t("warden.mess.deleteMessage"), [
                { text: t("common.cancel"), style: "cancel" },
                { text: t("warden.mess.delete"), style: "destructive", onPress: () => remove.mutate() },
              ])
            }
            className="h-11 w-11 items-center justify-center rounded-xl bg-destructive/10"
          >
            <Trash2 size={18} color={colors.destructive} />
          </Pressable>
        ) : null}
      </View>
      <Text className="text-sm text-muted-foreground">
        {(menu.mess_menu_items ?? []).slice().sort((a, b) => a.display_order - b.display_order).map((item) => item.item_name).join(", ")}
      </Text>
      <Text className="text-xs text-muted-foreground">{t("warden.mess.feedbackAverage", { average, count: ratings.length })}</Text>
      <View className="border-t border-border pt-3">
        <Text className="mb-2 text-xs font-semibold text-foreground">{t("warden.mess.headcount")}</Text>
        <View className="flex-row gap-2">
          <KeyboardAwareField className="flex-1">
            {({ onFocus }) => (
              <TextInput
                value={expected}
                onChangeText={setExpected}
                onFocus={onFocus}
                editable={editable}
                keyboardType="numeric"
                placeholder={t("warden.mess.expected")}
                placeholderTextColor={colors.mutedForeground}
                className="min-h-11 rounded-xl border border-border bg-background px-3 text-foreground"
              />
            )}
          </KeyboardAwareField>
          <KeyboardAwareField className="flex-1">
            {({ onFocus }) => (
              <TextInput
                value={actual}
                onChangeText={setActual}
                onFocus={onFocus}
                editable={editable}
                keyboardType="numeric"
                placeholder={t("warden.mess.actual")}
                placeholderTextColor={colors.mutedForeground}
                className="min-h-11 rounded-xl border border-border bg-background px-3 text-foreground"
              />
            )}
          </KeyboardAwareField>
          {editable ? (
            <Pressable onPress={() => saveHeadcount.mutate()} className="min-h-11 items-center justify-center rounded-xl bg-primary px-4">
              {saveHeadcount.isPending ? <ActivityIndicator color={colors.primaryForeground} /> : <Text className="text-sm font-semibold text-primary-foreground">{t("common.save")}</Text>}
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export default function WardenMessScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const toast = useAppToast();
  const queryClient = useQueryClient();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const propertyQ = useMyStaffProperty(userId, undefined, roleQ.data?.tenantId);
  const propertyId = propertyQ.data ?? null;
  const permissions = useWardenPermissions();
  const canManage = permissions.can("mess_manage");
  const [date, setDate] = useState(dateString(new Date()));
  const [meal, setMeal] = useState<Meal>("BREAKFAST");
  const [title, setTitle] = useState("");
  const [items, setItems] = useState("");
  const [serveTime, setServeTime] = useState("");
  const [showTimePicker, setShowTimePicker] = useState(false);
  const menusQ = useMessMenusForDate(propertyId, date);
  const studentsQ = useStudentsInProperty(propertyId);

  const tenantQ = useQuery({
    queryKey: ["mess-property-tenant", propertyId],
    enabled: !!propertyId,
    queryFn: async () => {
      const { data, error } = await supabase.from("properties").select("tenant_id").eq("id", propertyId!).single();
      if (error) throw error;
      return data.tenant_id as string;
    },
  });

  const menuIds = (menusQ.data ?? []).map((menu) => menu.id);
  const feedbackQ = useQuery({
    queryKey: ["mess-feedback-summary", propertyId, date, menuIds.join(",")],
    enabled: menuIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from("mess_feedback").select("mess_menu_id, rating").in("mess_menu_id", menuIds);
      if (error) throw error;
      return (data ?? []) as Feedback[];
    },
  });

  const ratingsByMenu = useMemo(() => {
    const result = new Map<string, number[]>();
    for (const feedback of feedbackQ.data ?? []) {
      result.set(feedback.mess_menu_id, [...(result.get(feedback.mess_menu_id) ?? []), feedback.rating]);
    }
    return result;
  }, [feedbackQ.data]);

  const publish = useMutation({
    mutationFn: async () => {
      if (!propertyId || !tenantQ.data) throw new Error(t("warden.scopeMissing"));
      const itemNames = items.split("\n").map((item) => item.trim()).filter(Boolean);
      if (!itemNames.length) throw new Error(t("warden.mess.itemsRequired"));
      if (serveTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(serveTime)) throw new Error(t("warden.mess.timeInvalid"));
      const now = new Date().toISOString();
      const { data: menu, error } = await supabase
        .from("mess_menus")
        .insert({
          tenant_id: tenantQ.data,
          property_id: propertyId,
          menu_date: date,
          meal,
          title: title.trim() || null,
          serve_time: serveTime || null,
          status: "PUBLISHED",
          created_by: userId,
          published_by: userId,
          published_at: now,
        })
        .select("id")
        .single();
      if (error) throw error;
      const { error: itemError } = await supabase.from("mess_menu_items").insert(
        itemNames.map((itemName, index) => ({
          tenant_id: tenantQ.data,
          property_id: propertyId,
          mess_menu_id: menu.id,
          item_name: itemName,
          display_order: index,
        })),
      );
      if (itemError) {
        await supabase.from("mess_menus").delete().eq("id", menu.id);
        throw itemError;
      }
    },
    onSuccess: () => {
      setTitle(""); setItems(""); setServeTime("");
      void queryClient.invalidateQueries({ queryKey: ["mess-menus"] });
    },
    onError: (error) =>
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description: error instanceof Error ? error.message : t("common.errorGeneric"),
      }),
  });

  const today = dateString(new Date());
  const loading = menusQ.isLoading || propertyQ.isLoading || tenantQ.isLoading;

  return (
    <View className="flex-1 bg-background">
      <WardenBackHeader title={t("warden.mess.title")} />
      <KeyboardAwareScroll contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View className="mb-4 flex-row items-center justify-between rounded-2xl border border-border bg-card p-2">
          <Pressable onPress={() => setDate((value) => addDays(value, -1))} className="h-11 w-11 items-center justify-center">
            <ChevronLeft size={20} color={colors.foreground} />
          </Pressable>
          <Pressable onPress={() => setDate(today)} className="min-h-11 items-center justify-center px-3">
            <Text className="text-sm font-semibold text-foreground">{date === today ? t("warden.mess.today") : date}</Text>
            {date !== today ? <Text className="text-xs text-primary">{t("warden.mess.goToday")}</Text> : null}
          </Pressable>
          <Pressable onPress={() => setDate((value) => addDays(value, 1))} className="h-11 w-11 items-center justify-center">
            <ChevronRight size={20} color={colors.foreground} />
          </Pressable>
        </View>

        {canManage ? (
          <View className="mb-4 gap-3 rounded-2xl border border-border bg-card p-4">
            <Text className="text-base font-semibold text-foreground">{t("warden.mess.publish")}</Text>
            <View className="flex-row flex-wrap gap-2">
              {MEALS.map((option) => (
                <Pressable key={option} onPress={() => setMeal(option)} className={`min-h-11 items-center justify-center rounded-full border px-3 ${meal === option ? "border-primary bg-primary/10" : "border-border"}`}>
                  <Text className={`text-xs font-medium ${meal === option ? "text-primary" : "text-foreground"}`}>{t(`warden.mess.meals.${option}`)}</Text>
                </Pressable>
              ))}
            </View>
            <KeyboardAwareField>
              {({ onFocus }) => (
                <TextInput value={title} onChangeText={setTitle} onFocus={onFocus} placeholder={t("warden.mess.titleOptional")} placeholderTextColor={colors.mutedForeground} className="min-h-11 rounded-xl border border-border bg-background px-3 text-foreground" />
              )}
            </KeyboardAwareField>
            <KeyboardAwareField>
              {({ onFocus }) => (
                <TextInput value={items} onChangeText={setItems} onFocus={onFocus} placeholder={t("warden.mess.itemsPlaceholder")} placeholderTextColor={colors.mutedForeground} multiline textAlignVertical="top" className="min-h-24 rounded-xl border border-border bg-background p-3 text-foreground" />
              )}
            </KeyboardAwareField>
            <Pressable
              onPress={() => setShowTimePicker(true)}
              accessibilityRole="button"
              accessibilityLabel={t("warden.mess.timePlaceholder")}
              className="min-h-11 flex-row items-center gap-2 rounded-xl border border-border bg-background px-3"
            >
              <Clock size={16} color={colors.mutedForeground} strokeWidth={1.8} />
              <Text
                className={`flex-1 text-sm ${serveTime ? "text-foreground" : "text-muted-foreground"}`}
              >
                {displayTimeLabel(serveTime, t("warden.mess.timePlaceholder"))}
              </Text>
              {serveTime ? (
                <Pressable
                  onPress={() => setServeTime("")}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.clear")}
                >
                  <Text className="text-xs text-muted-foreground">{t("common.clear")}</Text>
                </Pressable>
              ) : null}
            </Pressable>
            <TimePickerSheet
              visible={showTimePicker}
              value={serveTime}
              title={t("warden.mess.serveTime")}
              onClose={() => setShowTimePicker(false)}
              onConfirm={setServeTime}
            />
            <Pressable onPress={() => publish.mutate()} disabled={publish.isPending} className="min-h-11 items-center justify-center rounded-xl bg-primary">
              {publish.isPending ? <ActivityIndicator color={colors.primaryForeground} /> : <Text className="text-sm font-semibold text-primary-foreground">{t("warden.mess.publish")}</Text>}
            </Pressable>
          </View>
        ) : null}

        <Text className="mb-3 text-base font-semibold text-foreground">{t("warden.mess.menusForDate")}</Text>
        {loading ? <WardenMessScreenSkeleton rows={3} /> : null}
        {!loading && (menusQ.data ?? []).length === 0 ? <Text className="py-8 text-center text-sm text-muted-foreground">{t("warden.mess.empty")}</Text> : null}
        <View className="gap-3">
          {(menusQ.data ?? []).map((menu) => (
            <MenuCard key={menu.id} menu={menu} tenantId={tenantQ.data ?? null} userId={userId} activeStudents={studentsQ.data?.length ?? 0} ratings={ratingsByMenu.get(menu.id) ?? []} editable={canManage} />
          ))}
        </View>
      </KeyboardAwareScroll>
    </View>
  );
}
