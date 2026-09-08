import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { Bell, Send } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import {
  KeyboardAwareField,
  KeyboardAwareScroll,
} from "@/components/ui/KeyboardAwareScroll";
import { WardenBackHeader } from "@/components/warden/WardenBackHeader";
import { useAppToast } from "@/hooks/use-app-toast";
import { useMyStaffProperty, useWardenPermissions } from "@/lib/staff-scope";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";
import { WardenNoticesListSkeleton } from "@/components/warden/WardenSkeletons";
import { useThemeColors } from "@/theme/use-theme-colors";

const PRIORITIES = ["NORMAL", "IMPORTANT", "URGENT"] as const;
const AUDIENCES = ["ALL", "STUDENTS", "PARENTS"] as const;

function Chips<T extends string>({ options, value, onChange }: { options: readonly T[]; value: T; onChange: (value: T) => void }) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {options.map((option) => (
        <Pressable
          key={option}
          onPress={() => onChange(option)}
          className={`min-h-11 items-center justify-center rounded-full border px-3 ${
            value === option ? "border-primary bg-primary/10" : "border-border bg-background"
          }`}
        >
          <Text className={`text-xs font-medium ${value === option ? "text-primary" : "text-foreground"}`}>{option}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export default function WardenNoticesScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const toast = useAppToast();
  const queryClient = useQueryClient();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const propertyQ = useMyStaffProperty(userId, undefined, roleQ.data?.tenantId);
  const propertyId = propertyQ.data ?? null;
  const permissions = useWardenPermissions();
  const canPublish = permissions.can("notices_publish");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]>("NORMAL");
  const [audience, setAudience] = useState<(typeof AUDIENCES)[number]>("ALL");

  const propertyTenantQ = useQuery({
    queryKey: ["property-tenant", propertyId],
    enabled: !!propertyId,
    queryFn: async () => {
      const { data, error } = await supabase.from("properties").select("tenant_id").eq("id", propertyId!).single();
      if (error) throw error;
      return data.tenant_id as string;
    },
  });

  const noticesQ = useQuery({
    queryKey: ["warden-notices", propertyId],
    enabled: !!propertyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notices")
        .select("id, title, body, priority, audience_type, status, published_at, created_at")
        .eq("property_id", propertyId!)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  const publish = useMutation({
    mutationFn: async () => {
      if (!propertyId || !propertyTenantQ.data || !userId) throw new Error(t("warden.scopeMissing"));
      if (title.trim().length < 3 || body.trim().length < 3) throw new Error(t("warden.notices.validation"));
      const now = new Date().toISOString();
      const { error } = await supabase.from("notices").insert({
        tenant_id: propertyTenantQ.data,
        property_id: propertyId,
        title: title.trim(),
        body: body.trim(),
        priority,
        audience_type: audience,
        channels: ["IN_APP"],
        status: "PUBLISHED",
        publish_at: now,
        published_at: now,
        created_by: userId,
        published_by: userId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setTitle(""); setBody(""); setPriority("NORMAL"); setAudience("ALL");
      void queryClient.invalidateQueries({ queryKey: ["warden-notices", propertyId] });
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
      <WardenBackHeader title={t("warden.notices.title")} />
      <KeyboardAwareScroll contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {canPublish ? (
          <View className="mb-5 gap-3 rounded-2xl border border-border bg-card p-4">
            <View className="flex-row items-center gap-2">
              <Send size={17} color={colors.primary} />
              <Text className="text-base font-semibold text-foreground">{t("warden.notices.compose")}</Text>
            </View>
            <KeyboardAwareField>
              {({ onFocus }) => (
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  onFocus={onFocus}
                  placeholder={t("warden.notices.titlePlaceholder")}
                  placeholderTextColor={colors.mutedForeground}
                  className="min-h-11 rounded-xl border border-border bg-background px-3 text-foreground"
                />
              )}
            </KeyboardAwareField>
            <KeyboardAwareField>
              {({ onFocus }) => (
                <TextInput
                  value={body}
                  onChangeText={setBody}
                  onFocus={onFocus}
                  placeholder={t("warden.notices.bodyPlaceholder")}
                  placeholderTextColor={colors.mutedForeground}
                  multiline
                  textAlignVertical="top"
                  className="min-h-28 rounded-xl border border-border bg-background p-3 text-foreground"
                />
              )}
            </KeyboardAwareField>
            <Text className="text-xs font-medium text-muted-foreground">{t("warden.notices.priority")}</Text>
            <Chips options={PRIORITIES} value={priority} onChange={setPriority} />
            <Text className="text-xs font-medium text-muted-foreground">{t("warden.notices.audience")}</Text>
            <Chips options={AUDIENCES} value={audience} onChange={setAudience} />
            <Pressable onPress={() => publish.mutate()} disabled={publish.isPending} className="min-h-11 items-center justify-center rounded-xl bg-primary">
              {publish.isPending ? <ActivityIndicator color={colors.primaryForeground} /> : <Text className="text-sm font-semibold text-primary-foreground">{t("warden.notices.publish")}</Text>}
            </Pressable>
          </View>
        ) : null}

        <Text className="mb-3 text-base font-semibold text-foreground">{t("warden.notices.recent")}</Text>
        {noticesQ.isLoading ? <WardenNoticesListSkeleton rows={4} /> : null}
        {!noticesQ.isLoading && (noticesQ.data ?? []).length === 0 ? <Text className="py-8 text-center text-sm text-muted-foreground">{t("warden.notices.empty")}</Text> : null}
        <View className="gap-3">
          {(noticesQ.data ?? []).map((notice) => (
            <View key={notice.id} className="rounded-2xl border border-border bg-card p-4">
              <View className="flex-row items-start gap-3">
                <View className="h-9 w-9 items-center justify-center rounded-xl bg-primary/10"><Bell size={17} color={colors.primary} /></View>
                <View className="flex-1">
                  <Text className="text-sm font-semibold text-foreground">{notice.title}</Text>
                  <Text className="mt-1 text-sm text-muted-foreground">{notice.body}</Text>
                  <Text className="mt-2 text-xs text-muted-foreground">
                    {notice.priority} · {notice.audience_type} · {new Date(notice.published_at ?? notice.created_at).toLocaleDateString()}
                  </Text>
                </View>
              </View>
            </View>
          ))}
        </View>
      </KeyboardAwareScroll>
    </View>
  );
}
