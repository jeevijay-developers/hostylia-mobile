/**
 * Student Home — real data from Supabase.
 * HeroUI Card / Typography / Skeleton / Alert for Hostylia consistency.
 */
import {
  Alert,
  Card,
  Skeleton,
  Typography,
} from "heroui-native";
import { useRouter } from "expo-router";
import {
  BedDouble,
  DoorOpen,
  IndianRupee,
  UtensilsCrossed,
} from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, View } from "react-native";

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
import { NoticeListCard } from "@/components/student/NoticeListCard";
import { RoomAllocationSheet } from "@/components/student/RoomAllocationSheet";
import {
  HomeGreetingLineSkeleton,
  HomeNoticesSkeleton,
} from "@/components/student/StudentSkeletons";
import { StudentProfileButton } from "@/components/student/StudentProfileButton";
import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import { studentStack, studentTab } from "@/lib/routes";
import { fontDisplay } from "@/theme/fonts";
import { useThemeColors } from "@/theme/use-theme-colors";

function KycBanner() {
  const { t } = useTranslation();
  return (
    <Alert status="danger" className="mx-4 mb-4">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{t("student.kycBannerTitle")}</Alert.Title>
        <Alert.Description>{t("student.kycBannerDesc")}</Alert.Description>
      </Alert.Content>
    </Alert>
  );
}

interface QuickTileProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
  onPress?: () => void;
  valueLoading?: boolean;
}

function QuickTile({
  icon,
  label,
  value,
  sub,
  accent,
  onPress,
  valueLoading,
}: QuickTileProps) {
  const body = (
    <Card.Body className="gap-0.5 p-4">
      <View className="mb-2 h-9 w-9 items-center justify-center">{icon}</View>
      <Typography type="body-xs" color="muted">
        {label}
      </Typography>
      <Skeleton
        isLoading={valueLoading}
        variant="shimmer"
        className="h-5 w-24 rounded-md"
      >
        <Typography type="body" weight="semibold" numberOfLines={1}>
          {value}
        </Typography>
      </Skeleton>
      {sub ? (
        <Typography type="body-xs" color="muted" numberOfLines={1}>
          {sub}
        </Typography>
      ) : null}
    </Card.Body>
  );

  return (
    <Card
      className={`flex-1 overflow-hidden ${accent ? "border border-accent/20" : ""}`}
      variant={accent ? "secondary" : "default"}
    >
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={onPress}
          className="flex-1 active:opacity-80"
        >
          {body}
        </Pressable>
      ) : (
        body
      )}
    </Card>
  );
}

const GATE_PASS_OPEN = ["APPROVED", "ACTIVE"];
const GATE_PASS_PENDING = ["PENDING_WARDEN", "PENDING_PARENT"];

export default function StudentHomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const tabBarInset = useStudentTabBarInset();
  const [roomSheetOpen, setRoomSheetOpen] = useState(false);

  const student = useStudentSelf();
  const s = student.data;
  const studentId = s?.id ?? null;
  const propertyId = s?.property_id ?? null;

  const { complete: kycComplete, isLoading: kycLoading } =
    useKycComplete(studentId);
  const invoices = useStudentInvoices(studentId);
  const passes = useMyPasses(studentId);
  const menus = useMessMenusToday(propertyId);
  const notices = usePropertyNotices(propertyId, { limit: 5 });

  const greeting = getGreeting(new Date().getHours());
  const firstName = s?.full_name?.trim().split(" ")[0];
  const bed = s?.allocation?.beds;
  const roomNum = bed?.rooms?.room_number;
  const bedCode = bed?.code;

  const outstanding = (invoices.data ?? []).filter(
    (i) => i.balance_paise > 0 && i.status !== "VOID",
  );
  const totalOutstanding = outstanding.reduce(
    (sum, i) => sum + i.balance_paise,
    0,
  );

  const latestPass = (passes.data ?? [])[0] ?? null;
  const passStatus = latestPass?.status ?? null;
  const passLabel = passStatus
    ? GATE_PASS_PENDING.includes(passStatus)
      ? t("student.gatePassPending")
      : GATE_PASS_OPEN.includes(passStatus)
        ? passStatus
        : passStatus
    : "—";

  const menuCount = (menus.data ?? []).length;

  const openNotice = (id: string) => {
    router.push({ pathname: studentStack.noticeDetail, params: { id } });
  };

  return (
    <>
      <ScrollView
        className="flex-1 bg-background"
        contentContainerStyle={{ paddingBottom: tabBarInset }}
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-row items-center justify-between gap-3 px-4 pb-4 pt-2">
          <View className="min-w-0 flex-1">
            <Typography
              type="body-xs"
              color="muted"
              weight="medium"
              className="uppercase tracking-wider"
            >
              {t("student.greetingLabel")}
            </Typography>
            <Typography
              type="h2"
              className="mt-0.5"
              style={{ fontFamily: fontDisplay }}
            >
              {greeting}
              {firstName ? `, ${firstName}` : ""}
            </Typography>
            {student.isLoading ? (
              <HomeGreetingLineSkeleton />
            ) : bed ? (
              <Typography type="body-sm" color="muted" className="mt-0.5">
                {roomNum ? `Room ${roomNum} · ` : ""}Bed {bedCode}
              </Typography>
            ) : (
              <Typography type="body-sm" color="muted" className="mt-0.5">
                {s ? t("student.noAllocation") : t("student.greetingSub")}
              </Typography>
            )}
          </View>
          <StudentProfileButton />
        </View>

        {!kycLoading && !kycComplete && studentId ? <KycBanner /> : null}

        {!student.isLoading && !studentId ? (
          <Card className="mx-4 mb-4">
            <Card.Body className="p-5">
              <Typography type="body-sm" color="muted">
                {t("student.noStudentRecord")}
              </Typography>
            </Card.Body>
          </Card>
        ) : null}

        <View className="flex-row gap-3 px-4 pb-3">
          <QuickTile
            icon={
              <BedDouble size={18} color={colors.primary} strokeWidth={1.8} />
            }
            label={t("student.tileRoom")}
            value={bed ? `${roomNum ?? ""} / ${bedCode}`.trim() : "—"}
            sub={t("student.tileRoomSub")}
            valueLoading={student.isLoading}
            onPress={() => setRoomSheetOpen(true)}
          />
          <QuickTile
            icon={
              <IndianRupee size={18} color={colors.primary} strokeWidth={1.8} />
            }
            label={t("student.tileFees")}
            value={
              totalOutstanding > 0
                ? formatInr(totalOutstanding)
                : t("student.allClear")
            }
            sub={t("student.tileFeesSub")}
            valueLoading={invoices.isLoading}
            accent={totalOutstanding > 0}
            onPress={() => router.push(studentTab.fees)}
          />
        </View>

        <View className="flex-row gap-3 px-4 pb-5">
          <QuickTile
            icon={
              <DoorOpen size={18} color={colors.primary} strokeWidth={1.8} />
            }
            label={t("student.tileGatePass")}
            value={passLabel}
            sub={t("student.tileGatePassSub")}
            valueLoading={passes.isLoading}
            onPress={() => router.push(studentTab.gatePass)}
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
              menuCount > 0
                ? `${menuCount} meal${menuCount !== 1 ? "s" : ""}`
                : "—"
            }
            sub={t("student.tileMessSub")}
            valueLoading={menus.isLoading}
            onPress={() => router.push(studentTab.mess)}
          />
        </View>

        <View className="mb-2 flex-row items-end justify-between gap-3 px-4">
          <Typography
            type="h2"
            className="min-w-0 flex-1"
            style={{ fontFamily: fontDisplay }}
          >
            {t("student.noticeTitle")}
          </Typography>
          {propertyId ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("student.noticeSeeAll")}
              onPress={() => router.push(studentStack.notices)}
              hitSlop={8}
              className="pb-1 active:opacity-70"
            >
              <Typography
                type="body-sm"
                weight="semibold"
                className="text-accent"
              >
                {t("student.noticeSeeAll")}
              </Typography>
            </Pressable>
          ) : null}
        </View>

        <View className="mx-4 mb-2">
          {notices.isLoading ? (
            <HomeNoticesSkeleton />
          ) : (
            <NoticeListCard
              notices={notices.data ?? []}
              emptyLabel={t("student.noticePlaceholder")}
              onPressNotice={openNotice}
              previewLines={2}
            />
          )}
        </View>
      </ScrollView>

      <RoomAllocationSheet
        isOpen={roomSheetOpen}
        onOpenChange={setRoomSheetOpen}
        student={s}
      />
    </>
  );
}
