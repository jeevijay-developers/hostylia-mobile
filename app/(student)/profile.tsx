/**
 * Student Profile — real student data + room/bed + sign out.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import {
  BedDouble,
  Building2,
  ChevronRight,
  Globe,
  Hash,
  LogOut,
  UserCircle,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { supabase } from "@/lib/supabase";
import { useStudentSelf } from "@/lib/student-queries";
import { colors } from "@/theme/colors";

// ---------------------------------------------------------------------------
// Info row (non-interactive)
// ---------------------------------------------------------------------------

interface InfoRowProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  last?: boolean;
}

function InfoRow({ icon, label, value, last }: InfoRowProps) {
  return (
    <View
      className={`flex-row items-center gap-3 px-4 py-3.5 ${
        last ? "" : "border-b border-border"
      }`}
    >
      <View className="h-8 w-8 items-center justify-center rounded-xl bg-muted">{icon}</View>
      <View className="flex-1">
        <Text className="text-xs text-muted-foreground">{label}</Text>
        <Text className="text-sm font-medium text-foreground" numberOfLines={1}>
          {value || "—"}
        </Text>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Menu row (pressable)
// ---------------------------------------------------------------------------

interface MenuRowProps {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  last?: boolean;
  destructive?: boolean;
}

function MenuRow({ icon, label, onPress, last, destructive }: MenuRowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      className={`flex-row items-center gap-3 px-4 py-3.5 active:bg-muted ${
        last ? "" : "border-b border-border"
      }`}
      onPress={onPress}
    >
      <View
        className={`h-8 w-8 items-center justify-center rounded-xl ${
          destructive ? "bg-destructive/10" : "bg-muted"
        }`}
      >
        {icon}
      </View>
      <Text
        className={`flex-1 text-sm font-medium ${
          destructive ? "text-destructive" : "text-foreground"
        }`}
      >
        {label}
      </Text>
      {!destructive ? (
        <ChevronRight size={16} color={colors.mutedForeground} strokeWidth={1.8} />
      ) : null}
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

export default function StudentProfileScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const student = useStudentSelf();
  const s = student.data;

  const bed = s?.allocation?.beds;
  const roomNum = bed?.rooms?.room_number;
  const bedCode = bed?.code;
  const roomLabel = bed ? `Room ${roomNum ?? ""} · Bed ${bedCode}` : t("student.noAllocation");

  async function onSignOut() {
    await supabase.auth.signOut();
    queryClient.clear();
    router.replace("/login");
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: 32 }}
      showsVerticalScrollIndicator={false}
    >
      {/* Avatar + name */}
      <View className="items-center pt-8 pb-6">
        <View className="h-20 w-20 items-center justify-center rounded-full bg-muted border-2 border-border">
          {student.isLoading ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <UserCircle size={52} color={colors.primary} strokeWidth={1.4} />
          )}
        </View>
        <Text className="mt-3 text-lg font-semibold text-foreground">
          {s?.full_name ?? t("student.profileName")}
        </Text>
        <Text className="mt-0.5 text-sm text-muted-foreground">{t("student.profileRole")}</Text>
      </View>

      {/* Student info card */}
      <View className="mx-4 mb-4 rounded-2xl border border-border bg-card overflow-hidden">
        <InfoRow
          icon={<BedDouble size={16} color={colors.primary} strokeWidth={1.8} />}
          label={t("student.profileRoom")}
          value={roomLabel}
        />
        <InfoRow
          icon={<Building2 size={16} color={colors.primary} strokeWidth={1.8} />}
          label={t("student.profileProperty")}
          value={s?.property_id ? `Property ${s.property_id.slice(0, 8)}…` : "—"}
        />
        <InfoRow
          icon={<Hash size={16} color={colors.primary} strokeWidth={1.8} />}
          label={t("student.profileAdmission")}
          value={s?.admission_number ?? "—"}
          last
        />
      </View>

      {/* Settings card */}
      <View className="mx-4 mb-4 rounded-2xl border border-border bg-card overflow-hidden">
        <MenuRow
          icon={<Globe size={16} color={colors.primary} strokeWidth={1.8} />}
          label={t("student.profileLanguage")}
          onPress={() => {}}
          last
        />
      </View>

      {/* Sign out */}
      <View className="mx-4 rounded-2xl border border-border bg-card overflow-hidden">
        <MenuRow
          icon={<LogOut size={16} color={colors.destructive} strokeWidth={1.8} />}
          label={t("student.profileSignOut")}
          onPress={() => void onSignOut()}
          destructive
          last
        />
      </View>

      <Text className="mt-6 text-center text-xs text-muted-foreground">
        {t("common.appName")} · v1.0
      </Text>
    </ScrollView>
  );
}
