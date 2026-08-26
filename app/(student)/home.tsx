/**
 * Student Home — real data from Supabase.
 * Mirrors student.home.tsx on the web: greeting, KYC notice,
 * 4 quick-status tiles (Room/Bed, Fees, Gate Pass, Mess), and notices.
 */
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import {
  Bell,
  BedDouble,
  DoorOpen,
  IndianRupee,
  UtensilsCrossed,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";

import {
  useStudentSelf,
  useKycComplete,
  useStudentInvoices,
  useMyPasses,
  useMessMenusToday,
  usePropertyNotices,
  formatInr,
  getGreeting,
} from "@/lib/student-queries";
import { StudentProfileButton } from "@/components/student/StudentProfileButton";
import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import { fontDisplay } from "@/theme/fonts";
import { useThemeColors } from "@/theme/use-theme-colors";

// ---------------------------------------------------------------------------
// KYC banner (only shown when docs not yet uploaded)
// ---------------------------------------------------------------------------

function KycBanner() {
  const { t } = useTranslation();
  return (
    <View className="mx-4 mb-4 rounded-2xl border border-destructive/20 bg-destructive/5 p-4">
      <Text className="text-sm font-semibold text-destructive">
        {t("student.kycBannerTitle")}
      </Text>
      <Text className="mt-0.5 text-xs leading-4 text-destructive/80">
        {t("student.kycBannerDesc")}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Quick-status tile
// ---------------------------------------------------------------------------

interface QuickTileProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}

function QuickTile({ icon, label, value, sub, accent }: QuickTileProps) {
  return (
    <View
      className={`flex-1 rounded-2xl border bg-card p-4 ${
        accent ? "border-primary/20" : "border-border"
      }`}
    >
      <View className="mb-2 h-9 w-9 items-center justify-center">{icon}</View>
      <Text className="text-xs text-muted-foreground">{label}</Text>
      <Text
        className="mt-0.5 text-base font-semibold text-foreground"
        numberOfLines={1}
      >
        {value}
      </Text>
      {sub ? (
        <Text
          className="mt-0.5 text-xs text-muted-foreground"
          numberOfLines={1}
        >
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Notice card
// ---------------------------------------------------------------------------

function NoticeCard({ title, body }: { title: string; body: string | null }) {
  const colors = useThemeColors();
  return (
    <View className="mx-4 mb-3 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-start gap-3">
        <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-xl bg-muted">
          <Bell size={16} color={colors.primary} strokeWidth={1.8} />
        </View>
        <View className="flex-1">
          <Text
            className="text-sm font-semibold text-foreground"
            numberOfLines={2}
          >
            {title}
          </Text>
          {body ? (
            <Text
              className="mt-0.5 text-xs leading-4 text-muted-foreground"
              numberOfLines={3}
            >
              {body}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Main screen
// ---------------------------------------------------------------------------

const GATE_PASS_OPEN = ["APPROVED", "ACTIVE"];
const GATE_PASS_PENDING = ["PENDING_WARDEN", "PENDING_PARENT"];

export default function StudentHomeScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const tabBarInset = useStudentTabBarInset();

  const student = useStudentSelf();
  const s = student.data;
  const studentId = s?.id ?? null;
  const propertyId = s?.property_id ?? null;

  const { complete: kycComplete, isLoading: kycLoading } =
    useKycComplete(studentId);
  const invoices = useStudentInvoices(studentId);
  const passes = useMyPasses(studentId);
  const menus = useMessMenusToday(propertyId);
  const notices = usePropertyNotices(propertyId);

  const greeting = getGreeting(new Date().getHours());
  const firstName = s?.full_name?.trim().split(" ")[0];
  const bed = s?.allocation?.beds;
  const roomNum = bed?.rooms?.room_number;
  const bedCode = bed?.code;

  // Fees tile
  const outstanding = (invoices.data ?? []).filter(
    (i) => i.balance_paise > 0 && i.status !== "VOID",
  );
  const totalOutstanding = outstanding.reduce(
    (sum, i) => sum + i.balance_paise,
    0,
  );

  // Gate pass tile
  const latestPass = (passes.data ?? [])[0] ?? null;
  const passStatus = latestPass?.status ?? null;
  const passLabel = passStatus
    ? GATE_PASS_PENDING.includes(passStatus)
      ? t("student.gatePassPending")
      : GATE_PASS_OPEN.includes(passStatus)
        ? passStatus
        : passStatus
    : "—";

  // Mess tile
  const menuCount = (menus.data ?? []).length;

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: tabBarInset }}
      showsVerticalScrollIndicator={false}
    >
      {/* Greeting + profile */}
      <View className="flex-row items-center justify-between gap-3 px-4 pb-4 pt-2">
        <View className="min-w-0 flex-1">
          <Text className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {t("student.greetingLabel")}
          </Text>
          <Text
            className="mt-0.5 text-3xl font-bold text-foreground"
            style={{ fontFamily: fontDisplay }}
          >
            {greeting}
            {firstName ? `, ${firstName}` : ""}
          </Text>
          {student.isLoading ? (
            <ActivityIndicator
              size="small"
              color={colors.mutedForeground}
              style={{ alignSelf: "flex-start", marginTop: 4 }}
            />
          ) : bed ? (
            <Text className="mt-0.5 text-sm text-muted-foreground">
              {roomNum ? `Room ${roomNum} · ` : ""}Bed {bedCode}
            </Text>
          ) : (
            <Text className="mt-0.5 text-sm text-muted-foreground">
              {s ? t("student.noAllocation") : t("student.greetingSub")}
            </Text>
          )}
        </View>
        <StudentProfileButton />
      </View>

      {/* KYC banner */}
      {!kycLoading && !kycComplete && studentId ? <KycBanner /> : null}

      {/* No student record */}
      {!student.isLoading && !studentId ? (
        <View className="mx-4 mb-4 rounded-2xl border border-border bg-card p-5">
          <Text className="text-sm text-muted-foreground">
            {t("student.noStudentRecord")}
          </Text>
        </View>
      ) : null}

      {/* Tiles row 1 */}
      <View className="flex-row gap-3 px-4 pb-3">
        <QuickTile
          icon={
            <BedDouble size={18} color={colors.primary} strokeWidth={1.8} />
          }
          label={t("student.tileRoom")}
          value={bed ? `${roomNum ?? ""} / ${bedCode}`.trim() : "—"}
          sub={t("student.tileRoomSub")}
        />
        <QuickTile
          icon={
            <IndianRupee size={18} color={colors.primary} strokeWidth={1.8} />
          }
          label={t("student.tileFees")}
          value={
            invoices.isLoading
              ? "…"
              : totalOutstanding > 0
                ? formatInr(totalOutstanding)
                : t("student.allClear")
          }
          sub={t("student.tileFeesSub")}
          accent={totalOutstanding > 0}
        />
      </View>

      {/* Tiles row 2 */}
      <View className="flex-row gap-3 px-4 pb-5">
        <QuickTile
          icon={<DoorOpen size={18} color={colors.primary} strokeWidth={1.8} />}
          label={t("student.tileGatePass")}
          value={passes.isLoading ? "…" : passLabel}
          sub={t("student.tileGatePassSub")}
        />
        <QuickTile
          icon={
            <UtensilsCrossed
              size={18}
              color={colors.primary}
              strokeWidth={1.8}
            />
          }
          label={t("student.tileMess")}
          value={
            menus.isLoading
              ? "…"
              : menuCount > 0
                ? `${menuCount} meal${menuCount !== 1 ? "s" : ""}`
                : "—"
          }
          sub={t("student.tileMessSub")}
        />
      </View>

      {/* Notices */}
      {(notices.data ?? []).length > 0 ? (
        <>
          <View className="mx-4 mb-2">
            <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("student.noticeTitle")}
            </Text>
          </View>
          {(notices.data ?? []).map((n) => (
            <NoticeCard key={n.id} title={n.title} body={n.body} />
          ))}
        </>
      ) : (
        <>
          <View className="mx-4 mb-2">
            <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("student.noticeTitle")}
            </Text>
          </View>
          <View className="mx-4 rounded-2xl border border-border bg-card px-4 py-5 items-center">
            <Text className="text-sm text-muted-foreground">
              {t("student.noticePlaceholder")}
            </Text>
          </View>
        </>
      )}
    </ScrollView>
  );
}
