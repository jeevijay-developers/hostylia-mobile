/**
 * Warden Gate — approvals, QR camera scan (expo-camera), manual scan fallback,
 * visitors (register/check-in/check-out), and live feed.
 * Mirrors web warden.gate.tsx adapted for React Native.
 * QR payload: {id: passId, t: token} — SHA-256 validated client-side by
 * warden-mutations.scanGatePass (same algorithm as web operations.functions.ts).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useLocalSearchParams } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronRight,
  Clock,
  DoorOpen,
  LogIn,
  LogOut,
  QrCode,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/components/EmptyState";
import {
  KeyboardAwareField,
  KeyboardAwareScroll,
  KeyboardAwareView,
} from "@/components/ui/KeyboardAwareScroll";
import { WardenScreenChrome } from "@/components/warden/WardenScreenChrome";
import { WardenFilterSelect } from "@/components/warden/ui";
import { useAppToast } from "@/hooks/use-app-toast";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { debugSessionLog } from "@/lib/debug-session-log";
import { useResolvedRole } from "@/lib/user-role";
import { useMyStaffProperty } from "@/lib/staff-scope";
import {
  useGatePasses,
  useGateEventsFeed,
  useVisitors,
  useStudentsInProperty,
  type GatePassWithStudent,
  type VisitorRow,
  type GateEventRow,
} from "@/lib/ops";
import {
  decideGatePass,
  scanGatePass,
  checkVisitor,
  createVisitor,
} from "@/lib/warden-mutations";
import { WardenGateListSkeleton } from "@/components/warden/WardenSkeletons";
import { useThemeColors } from "@/theme/use-theme-colors";
import { Tabs } from "heroui-native";

// ── Helpers ───────────────────────────────────────────────────────────────────

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

type ThemeColors = ReturnType<typeof useThemeColors>;

function avatarBgFg(i: number, colors: ThemeColors) {
  const palette = [
    { bg: colors.infoSoft, fg: colors.info },
    { bg: colors.successSoft, fg: colors.success },
    { bg: colors.warningSoft, fg: colors.warning },
    { bg: colors.destructiveSoft, fg: colors.destructive },
  ];
  return palette[i % palette.length];
}

function statusColor(status: string, colors: ThemeColors): string {
  if (status.includes("REJECT") || status === "CANCELLED") return colors.destructive;
  if (status.includes("PENDING") || status === "REQUESTED") return colors.warning;
  if (status.includes("APPROVED") || status.includes("ACTIVE") || status.includes("CHECKED_IN") || status === "COMPLETED") return colors.success;
  return colors.mutedForeground;
}

function statusBg(status: string, colors: ThemeColors): string {
  if (status.includes("REJECT") || status === "CANCELLED") return colors.destructiveSoft;
  if (status.includes("PENDING") || status === "REQUESTED") return colors.warningSoft;
  if (status.includes("APPROVED") || status.includes("ACTIVE") || status.includes("CHECKED_IN") || status === "COMPLETED") return colors.successSoft;
  return colors.muted;
}

function roomOf(allocs: Array<{ status: string; rooms?: { room_number: string } | null }> | undefined) {
  return allocs?.find((a) => a.status === "ACTIVE")?.rooms?.room_number;
}

const TODAY = new Date().toISOString().slice(0, 10);

type GateTab = "approvals" | "scan" | "visitors" | "feed";

// ── Tab bar (HeroUI animated indicator) ───────────────────────────────────────

function GateTabBar({
  tab,
  onChange,
  pendingCount,
}: {
  tab: GateTab;
  onChange: (next: GateTab) => void;
  pendingCount?: number;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => onChange(value as GateTab)}
      variant="secondary"
      className="border-b border-border bg-card"
    >
      <Tabs.List className="bg-transparent px-2">
        <Tabs.ScrollView scrollAlign="center">
          <Tabs.Indicator
            className="bg-warning"
            style={{ backgroundColor: colors.warning }}
          />
          {(
            [
              {
                value: "approvals" as const,
                label: t("warden.gateScreen.approvals"),
                badge: pendingCount,
              },
              {
                value: "scan" as const,
                label: t("warden.gateScreen.scanner"),
              },
              {
                value: "visitors" as const,
                label: t("warden.gateScreen.visitors"),
              },
              {
                value: "feed" as const,
                label: t("warden.gateScreen.activity"),
              },
            ] as const
          ).map((item) => (
            <Tabs.Trigger key={item.value} value={item.value} className="min-h-11 px-3">
              <View className="flex-row items-center gap-1.5">
                <Tabs.Label
                  className={
                    tab === item.value ? "font-semibold text-warning" : "text-muted-foreground"
                  }
                >
                  {item.label}
                </Tabs.Label>
                {"badge" in item && item.badge !== undefined && item.badge > 0 ? (
                  <View
                    className="h-4.5 min-w-4.5 items-center justify-center rounded-full px-1"
                    style={{ backgroundColor: colors.warning }}
                  >
                    <Text style={{ color: colors.background, fontSize: 10, fontWeight: "700" }}>
                      {item.badge}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Tabs.Trigger>
          ))}
        </Tabs.ScrollView>
      </Tabs.List>
    </Tabs>
  );
}

// ── Gate Pass Card ────────────────────────────────────────────────────────────

function GatePassCard({
  pass,
  index,
  showActions,
  onApprove,
  onReject,
  onDetails,
  isPending,
}: {
  pass: GatePassWithStudent;
  index: number;
  showActions?: boolean;
  onApprove?: () => void;
  onReject?: () => void;
  onDetails?: () => void;
  isPending?: boolean;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { bg, fg } = avatarBgFg(index, colors);
  const name = pass.students?.full_name ?? pass.pass_number;
  const room = roomOf(pass.students?.allocations);

  return (
    <View className="mx-4 mb-3 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-start gap-3">
        <View className="h-11 w-11 rounded-full items-center justify-center" style={{ backgroundColor: bg }}>
          <Text style={{ color: fg, fontSize: 13, fontWeight: "700" }}>{initials(name)}</Text>
        </View>
        <View className="flex-1 min-w-0">
          <Text className="text-sm font-semibold text-foreground" numberOfLines={1}>{pass.pass_number}</Text>
          <Text className="text-xs text-muted-foreground" numberOfLines={1}>
            {pass.students?.full_name ?? "—"}
            {room ? ` · ${t("warden.gateScreen.roomLabel", { room })}` : ""}
          </Text>
          <Text className="text-xs text-muted-foreground mt-1">{pass.reason}</Text>
          <View className="flex-row items-center gap-1.5 mt-1.5">
            <Clock size={11} color={colors.warning} strokeWidth={1.8} />
            <Text className="text-xs text-muted-foreground">
              {t("warden.gateScreen.outAt", {
                time: new Date(pass.out_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" }),
              })}
            </Text>
          </View>
          <View className="flex-row items-center gap-1.5 mt-0.5">
            <LogIn size={11} color={colors.success} strokeWidth={1.8} />
            <Text className="text-xs text-muted-foreground">
              {t("warden.gateScreen.inAt", {
                time: new Date(pass.expected_in_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" }),
              })}
            </Text>
          </View>
          <View
            className="self-start rounded-full mt-2 px-2.5 py-1"
            style={{ backgroundColor: statusBg(pass.status, colors) }}
          >
            <Text style={{ color: statusColor(pass.status, colors), fontSize: 11, fontWeight: "600" }}>
              {pass.status.replace(/_/g, " ")}
            </Text>
          </View>
        </View>
      </View>
      {(showActions || onDetails) && (
        <View className="flex-row gap-2 mt-3 border-t border-border pt-3">
          {onDetails && (
            <Pressable
              onPress={onDetails}
              accessibilityRole="button"
              className="min-h-11 flex-1 items-center justify-center rounded-xl border border-border"
            >
              <Text className="text-xs font-medium text-foreground">{t("warden.gateScreen.details")}</Text>
            </Pressable>
          )}
          {showActions && onReject && (
            <Pressable
              onPress={onReject}
              disabled={isPending}
              accessibilityRole="button"
              className="min-h-11 flex-1 items-center justify-center rounded-xl border border-destructive/30"
              style={{ opacity: isPending ? 0.5 : 1 }}
            >
              <View className="flex-row items-center gap-1">
                <X size={13} color={colors.destructive} strokeWidth={2} />
                <Text style={{ color: colors.destructive, fontSize: 12, fontWeight: "600" }}>
                  {t("warden.gateScreen.reject")}
                </Text>
              </View>
            </Pressable>
          )}
          {showActions && onApprove && (
            <Pressable
              onPress={onApprove}
              disabled={isPending}
              accessibilityRole="button"
              className="min-h-11 flex-1 items-center justify-center rounded-xl"
              style={{ backgroundColor: colors.warning, opacity: isPending ? 0.5 : 1 }}
            >
              <View className="flex-row items-center gap-1">
                <Check size={13} color={colors.background} strokeWidth={2} />
                <Text style={{ color: colors.background, fontSize: 12, fontWeight: "600" }}>
                  {t("warden.gateScreen.approve")}
                </Text>
              </View>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

// ── Visitor Card ──────────────────────────────────────────────────────────────

function VisitorCard({
  visitor,
  index,
  onCheckIn,
  onCheckOut,
}: {
  visitor: VisitorRow;
  index: number;
  onCheckIn?: () => void;
  onCheckOut?: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { bg, fg } = avatarBgFg(index, colors);
  const room = roomOf(visitor.students?.allocations);

  return (
    <View className="mx-4 mb-3 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-start gap-3">
        <View className="h-10 w-10 rounded-full items-center justify-center" style={{ backgroundColor: bg }}>
          <Text style={{ color: fg, fontSize: 12, fontWeight: "700" }}>{initials(visitor.name)}</Text>
        </View>
        <View className="flex-1 min-w-0">
          <Text className="text-sm font-semibold text-foreground" numberOfLines={1}>{visitor.name}</Text>
          <Text className="text-xs text-muted-foreground">{visitor.phone}</Text>
          <Text className="text-xs text-muted-foreground" numberOfLines={1}>
            {t("warden.gateScreen.host", { name: visitor.students?.full_name ?? "—" })}
            {room ? ` · ${t("warden.gateScreen.roomLabel", { room })}` : ""}
          </Text>
          {visitor.expected_at && (
            <Text className="text-xs text-muted-foreground mt-0.5">
              {t("warden.gateScreen.expected", {
                time: new Date(visitor.expected_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" }),
              })}
            </Text>
          )}
          <View
            className="self-start rounded-full mt-1.5 px-2.5 py-1"
            style={{ backgroundColor: statusBg(visitor.status, colors) }}
          >
            <Text style={{ color: statusColor(visitor.status, colors), fontSize: 11, fontWeight: "600" }}>
              {visitor.status.replace(/_/g, " ")}
            </Text>
          </View>
        </View>
      </View>
      {(onCheckIn || onCheckOut) && (
        <View className="flex-row gap-2 mt-3 border-t border-border pt-3">
          {onCheckIn && visitor.status !== "CHECKED_IN" && visitor.status !== "CHECKED_OUT" && (
            <Pressable
              onPress={onCheckIn}
              accessibilityRole="button"
              className="min-h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl bg-success"
            >
              <LogIn size={13} color={colors.background} strokeWidth={2} />
              <Text style={{ color: colors.background, fontSize: 12, fontWeight: "600" }}>
                {t("warden.gateScreen.checkIn")}
              </Text>
            </Pressable>
          )}
          {onCheckOut && visitor.status === "CHECKED_IN" && (
            <Pressable
              onPress={onCheckOut}
              accessibilityRole="button"
              className="min-h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-border"
            >
              <LogOut size={13} color={colors.foreground} strokeWidth={2} />
              <Text className="text-sm font-medium text-foreground">
                {t("warden.gateScreen.checkOut")}
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

// ── QR Camera Scanner ─────────────────────────────────────────────────────────

type ScanState = "idle" | "scanning" | "validating" | "success" | "error";

function QrCameraScanner({
  direction,
  onDirectionChange,
  userId,
  onScanSuccess,
  onManualScan,
}: {
  direction: "IN" | "OUT";
  onDirectionChange: (direction: "IN" | "OUT") => void;
  userId: string | null;
  onScanSuccess: () => void;
  onManualScan: (passId: string, token: string) => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const toast = useAppToast();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanState, setScanState] = useState<ScanState>("idle");
  const [scanMessage, setScanMessage] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [passId, setPassId] = useState("");
  const [token, setToken] = useState("");
  const scannedRef = useRef(false);

  async function handleBarcode(data: string) {
    if (scannedRef.current) return;
    scannedRef.current = true;
    setScanState("validating");
    setCameraOpen(false);

    let payload: { id?: string; t?: string };
    try {
      payload = JSON.parse(data) as { id?: string; t?: string };
    } catch {
      setScanState("error");
      setScanMessage(t("warden.gateScreen.invalidQr"));
      return;
    }

    if (!payload.id || !payload.t) {
      setScanState("error");
      setScanMessage(t("warden.gateScreen.invalidQr"));
      return;
    }

    if (!userId) {
      setScanState("error");
      setScanMessage(t("warden.gateScreen.notAuthenticated"));
      return;
    }

    try {
      await scanGatePass({ pass_id: payload.id, token: payload.t, direction, userId });
      setScanState("success");
      setScanMessage(
        direction === "OUT"
          ? t("warden.gateScreen.checkedOut")
          : t("warden.gateScreen.checkedIn"),
      );
      onScanSuccess();
    } catch (e) {
      setScanState("error");
      setScanMessage((e as Error).message ?? t("warden.gateScreen.scanFailed"));
    }
  }

  function reset() {
    setScanState("idle");
    setScanMessage("");
    scannedRef.current = false;
  }

  return (
    <View className="space-y-3">
      {/* Camera trigger */}
      {scanState === "idle" && (
        <Pressable
          onPress={async () => {
            if (!permission?.granted) {
              const result = await requestPermission();
              if (!result.granted) {
                toast.show({
                  variant: "warning",
                  label: t("warden.gateScreen.cameraPermissionTitle"),
                  description: t("warden.gateScreen.cameraPermissionBody"),
                });
                return;
              }
            }
            scannedRef.current = false;
            setCameraOpen(true);
          }}
          accessibilityRole="button"
          className="flex-row items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary/30 py-8"
        >
          <QrCode size={24} color={colors.primary} strokeWidth={1.8} />
          <Text style={{ color: colors.primary, fontSize: 15, fontWeight: "600" }}>
            {t("warden.gateScreen.scanQr")}
          </Text>
        </Pressable>
      )}

      {scanState === "validating" && (
        <View className="items-center justify-center py-8 gap-3">
          <ActivityIndicator color={colors.primary} size="large" />
          <Text className="text-sm text-muted-foreground">
            {t("warden.gateScreen.validating")}
          </Text>
        </View>
      )}

      {scanState === "success" && (
        <View className="rounded-2xl bg-success/10 border border-success/30 p-4 items-center gap-2">
          <Text style={{ color: colors.success, fontSize: 15, fontWeight: "700" }}>✓ {scanMessage}</Text>
          <Pressable onPress={reset} accessibilityRole="button">
            <Text style={{ color: colors.success, fontSize: 13, textDecorationLine: "underline" }}>
              {t("warden.gateScreen.scanAnother")}
            </Text>
          </Pressable>
        </View>
      )}

      {scanState === "error" && (
        <View className="rounded-2xl bg-destructive/10 border border-destructive/30 p-4 gap-2">
          <Text style={{ color: colors.destructive, fontSize: 13, fontWeight: "600" }}>
            {t("warden.gateScreen.scanFailed")}
          </Text>
          <Text style={{ color: colors.destructive, fontSize: 12 }}>{scanMessage}</Text>
          <Pressable onPress={reset} accessibilityRole="button">
            <Text style={{ color: colors.destructive, fontSize: 12, textDecorationLine: "underline" }}>
              {t("warden.gateScreen.tryAgain")}
            </Text>
          </Pressable>
        </View>
      )}

      {/* Camera modal */}
      <Modal visible={cameraOpen} animationType="slide" onRequestClose={() => setCameraOpen(false)}>
        <View className="flex-1 bg-black">
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={({ data }) => { void handleBarcode(data); }}
          />
          <View className="absolute top-12 left-0 right-0 items-center">
            <View className="rounded-2xl px-4 py-2" style={{ backgroundColor: colors.foreground }}>
              <Text style={{ color: colors.background, fontSize: 14 }}>
                {t("warden.gateScreen.pointAtQr")}
              </Text>
            </View>
          </View>
          <View className="absolute top-12 right-4">
            <Pressable
              onPress={() => setCameraOpen(false)}
              accessibilityRole="button"
              className="h-11 w-11 items-center justify-center rounded-full"
              style={{ backgroundColor: colors.foreground }}
            >
              <X size={22} color={colors.background} strokeWidth={2} />
            </Pressable>
          </View>
          {/* Direction toggle overlaid at bottom */}
          <View className="absolute bottom-12 left-0 right-0 flex-row justify-center gap-3">
            <Pressable
              onPress={() => {
                // #region agent log
                debugSessionLog({ hypothesisId: "H2", location: "gate.tsx:camera-out", message: "camera direction OUT", data: { from: direction } });
                // #endregion
                onDirectionChange("OUT");
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: direction === "OUT" }}
              className="rounded-full px-5 py-2"
              style={{ backgroundColor: direction === "OUT" ? colors.warning : "rgba(0,0,0,0.5)" }}
            >
              <Text style={{ color: "#fff", fontWeight: "600" }}>
                {t("warden.gateScreen.checkOut")}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                // #region agent log
                debugSessionLog({ hypothesisId: "H2", location: "gate.tsx:camera-in", message: "camera direction IN", data: { from: direction } });
                // #endregion
                onDirectionChange("IN");
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: direction === "IN" }}
              className="rounded-full px-5 py-2"
              style={{ backgroundColor: direction === "IN" ? colors.success : "rgba(0,0,0,0.5)" }}
            >
              <Text style={{ color: "#fff", fontWeight: "600" }}>
                {t("warden.gateScreen.checkIn")}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Manual fallback */}
      <View className="rounded-2xl border border-border bg-default/40 p-4 gap-3">
        <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t("warden.gateScreen.manualEntry")}
        </Text>
        <KeyboardAwareField>
          {({ onFocus }) => (
            <TextInput
              className="rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground"
              placeholder={t("warden.gateScreen.passIdPlaceholder")}
              placeholderTextColor={colors.mutedForeground}
              value={passId}
              onChangeText={setPassId}
              onFocus={onFocus}
              autoCapitalize="none"
              autoCorrect={false}
            />
          )}
        </KeyboardAwareField>
        <KeyboardAwareField>
          {({ onFocus }) => (
            <TextInput
              className="rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground"
              placeholder={t("warden.gateScreen.qrTokenPlaceholder")}
              placeholderTextColor={colors.mutedForeground}
              value={token}
              onChangeText={setToken}
              onFocus={onFocus}
              autoCapitalize="none"
              autoCorrect={false}
            />
          )}
        </KeyboardAwareField>
        <Pressable
          onPress={() => { onManualScan(passId.trim(), token.trim()); setPassId(""); setToken(""); }}
          disabled={!passId.trim() || !token.trim()}
          accessibilityRole="button"
          className="rounded-xl bg-primary py-2.5 items-center"
          style={{ opacity: !passId.trim() || !token.trim() ? 0.5 : 1 }}
        >
          <Text className="text-sm font-semibold text-primary-foreground">
            {t("warden.gateScreen.submitManual")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

// ── Register Visitor Modal ────────────────────────────────────────────────────

function RegisterVisitorModal({
  propertyId,
  userId,
  onClose,
}: {
  propertyId: string | null;
  userId: string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const toast = useAppToast();
  const qc = useQueryClient();
  const studentsQ = useStudentsInProperty(propertyId);
  const [hostId, setHostId] = useState("");
  const [hostSearch, setHostSearch] = useState("");
  const debouncedHostSearch = useDebouncedValue(hostSearch, 300);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [purpose, setPurpose] = useState("");

  const filteredStudents = useMemo(() => {
    const q = debouncedHostSearch.trim().toLowerCase();
    if (!q) return (studentsQ.data ?? []).slice(0, 20);
    return (studentsQ.data ?? []).filter((s) => s.full_name.toLowerCase().includes(q)).slice(0, 20);
  }, [studentsQ.data, debouncedHostSearch]);

  const selectedStudent = (studentsQ.data ?? []).find((s) => s.id === hostId);

  const registerMut = useMutation({
    mutationFn: async () => {
      if (!hostId) throw new Error(t("warden.gateScreen.selectHost"));
      if (name.trim().length < 2) throw new Error(t("warden.gateScreen.nameTooShort"));
      if (phone.trim().length < 6) throw new Error(t("warden.gateScreen.invalidPhone"));
      if (purpose.trim().length < 2) throw new Error(t("warden.gateScreen.purposeTooShort"));
      await createVisitor({ host_student_id: hostId, name: name.trim(), phone: phone.trim(), purpose: purpose.trim() });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["visitors"] });
      toast.show({
        variant: "success",
        label: t("warden.gateScreen.registered"),
        description: t("warden.gateScreen.registeredMessage"),
      });
      onClose();
    },
    onError: (e) =>
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description: (e as Error).message,
      }),
  });

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAwareView>
      <View className="flex-1 bg-background">
        <View className="flex-row items-center justify-between border-b border-border bg-card px-4 py-4">
          <Text className="text-base font-bold text-foreground">{t("warden.gateScreen.registerVisitor")}</Text>
          <Pressable onPress={onClose} accessibilityRole="button">
            <X size={20} color={colors.mutedForeground} strokeWidth={1.8} />
          </Pressable>
        </View>

        <KeyboardAwareScroll
          contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
        >
          {/* Host student picker */}
          <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
            {t("warden.gateScreen.hostStudent")}
          </Text>
          {selectedStudent ? (
            <Pressable
              onPress={() => { setHostId(""); setHostSearch(""); }}
              className="flex-row items-center justify-between rounded-xl border border-primary bg-primary/5 px-3 py-2.5 mb-4"
            >
              <Text style={{ color: colors.primary, fontSize: 14 }}>
                {selectedStudent.full_name} · {selectedStudent.admission_number}
              </Text>
              <X size={14} color={colors.primary} strokeWidth={2} />
            </Pressable>
          ) : (
            <>
              <View className="flex-row items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 mb-2">
                <Search size={14} color={colors.mutedForeground} strokeWidth={1.8} />
                <KeyboardAwareField className="flex-1">
                  {({ onFocus }) => (
                    <TextInput
                      className="text-sm text-foreground"
                      placeholder={t("warden.gateScreen.searchStudents")}
                      placeholderTextColor={colors.mutedForeground}
                      value={hostSearch}
                      onChangeText={setHostSearch}
                      onFocus={onFocus}
                    />
                  )}
                </KeyboardAwareField>
              </View>
              <View className="rounded-xl border border-border bg-card mb-4 overflow-hidden" style={{ maxHeight: 160 }}>
                <FlatList
                  data={filteredStudents}
                  keyExtractor={(s) => s.id}
                  renderItem={({ item: s }) => (
                    <Pressable
                      onPress={() => { setHostId(s.id); setHostSearch(""); }}
                      className="px-3 py-2.5 border-b border-border"
                    >
                      <Text className="text-sm text-foreground" numberOfLines={1}>
                        {s.full_name} · <Text className="text-muted-foreground">{s.admission_number}</Text>
                      </Text>
                    </Pressable>
                  )}
                  ListEmptyComponent={
                    <View className="p-4 items-center">
                      <Text className="text-xs text-muted-foreground">{t("warden.gateScreen.noStudentsFound")}</Text>
                    </View>
                  }
                />
              </View>
            </>
          )}

          <FormField label={t("warden.gateScreen.visitorName")} value={name} onChange={setName} placeholder={t("warden.gateScreen.visitorNamePlaceholder")} />
          <FormField label={t("warden.gateScreen.phone")} value={phone} onChange={setPhone} placeholder={t("warden.gateScreen.phonePlaceholder")} keyboardType="phone-pad" />
          <FormField label={t("warden.gateScreen.purpose")} value={purpose} onChange={setPurpose} placeholder={t("warden.gateScreen.purposePlaceholder")} />

          <Pressable
            onPress={() => registerMut.mutate()}
            disabled={registerMut.isPending || !hostId || !name.trim() || !phone.trim() || !purpose.trim()}
            accessibilityRole="button"
            className="mt-4 rounded-xl bg-primary py-3 items-center"
            style={{
              opacity: registerMut.isPending || !hostId || !name.trim() || !phone.trim() || !purpose.trim() ? 0.5 : 1,
            }}
          >
            {registerMut.isPending ? (
              <ActivityIndicator color={colors.primaryForeground} />
            ) : (
              <Text className="text-sm font-semibold text-primary-foreground">{t("warden.gateScreen.registerVisitor")}</Text>
            )}
          </Pressable>
        </KeyboardAwareScroll>
      </View>
      </KeyboardAwareView>
    </Modal>
  );
}

function FormField({
  label,
  value,
  onChange,
  placeholder,
  keyboardType,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "phone-pad";
}) {
  const colors = useThemeColors();
  return (
    <KeyboardAwareField className="mb-4">
      {({ onFocus }) => (
        <>
          <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
            {label}
          </Text>
          <TextInput
            className="rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground"
            placeholder={placeholder}
            placeholderTextColor={colors.mutedForeground}
            value={value}
            onChangeText={onChange}
            onFocus={onFocus}
            keyboardType={keyboardType ?? "default"}
          />
        </>
      )}
    </KeyboardAwareField>
  );
}

// ── Feed Event Row (compact table-like) ───────────────────────────────────────

function FeedRow({
  event,
  index,
  isLast,
}: {
  event: GateEventRow;
  index: number;
  isLast: boolean;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { bg, fg } = avatarBgFg(index, colors);
  const isVisitor = !!event.visitors;
  const name = event.students?.full_name ?? event.visitors?.name ?? "—";
  const room = roomOf(event.students?.allocations) ?? roomOf(event.visitors?.students?.allocations);
  const hostName = isVisitor ? event.visitors?.students?.full_name : undefined;
  const isIn = event.direction === "IN";

  return (
    <View
      className={`flex-row items-center gap-3 px-3 py-3 ${isLast ? "" : "border-b border-border"}`}
    >
      <View
        className="h-8 w-8 items-center justify-center rounded-full"
        style={{ backgroundColor: bg }}
      >
        <Text style={{ color: fg, fontSize: 10, fontWeight: "700" }}>{initials(name)}</Text>
      </View>
      <View className="min-w-0 flex-1">
        <View className="mb-0.5 flex-row items-center gap-1.5">
          <View
            className="rounded-full px-1.5 py-0.5"
            style={{ backgroundColor: isIn ? colors.successSoft : colors.muted }}
          >
            <Text
              style={{
                color: isIn ? colors.success : colors.mutedForeground,
                fontSize: 10,
                fontWeight: "700",
              }}
            >
              {event.direction}
            </Text>
          </View>
          <Text className="min-w-0 flex-1 text-sm font-medium text-foreground" numberOfLines={1}>
            {name}
          </Text>
          {event.is_late ? (
            <View className="rounded-full bg-destructive/15 px-1.5 py-0.5">
              <Text style={{ color: colors.destructive, fontSize: 10, fontWeight: "700" }}>
                {t("warden.gateScreen.late")}
              </Text>
            </View>
          ) : null}
        </View>
        {(hostName || room) ? (
          <Text className="text-xs text-muted-foreground" numberOfLines={1}>
            {hostName ? t("warden.gateScreen.host", { name: hostName }) : ""}
            {hostName && room ? " · " : ""}
            {room ? t("warden.gateScreen.roomLabel", { room }) : ""}
          </Text>
        ) : null}
      </View>
      <Text className="shrink-0 text-[11px] text-muted-foreground">
        {new Date(event.event_at).toLocaleString("en-IN", {
          dateStyle: "short",
          timeStyle: "short",
        })}
      </Text>
    </View>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────

const APPROVAL_STATUSES = {
  PENDING: ["PENDING_WARDEN", "PENDING_PARENT"],
  APPROVED: ["APPROVED", "ACTIVE", "COMPLETED"],
  REJECTED: ["REJECTED"],
  EXPIRED: ["EXPIRED"],
} as const;

type ApprovalFilter = keyof typeof APPROVAL_STATUSES;

function parseGateTab(value: string | string[] | undefined): GateTab | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === "approvals" || raw === "scan" || raw === "visitors" || raw === "feed") {
    return raw;
  }
  return null;
}

export default function WardenGateScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const toast = useAppToast();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ tab?: string | string[] }>();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const propQ = useMyStaffProperty(userId);
  const propertyId = propQ.data ?? null;

  const [tab, setTab] = useState<GateTab>(() => parseGateTab(params.tab) ?? "approvals");
  const [approvalFilter, setApprovalFilter] = useState<ApprovalFilter>("PENDING");
  const [scanDirection, setScanDirection] = useState<"IN" | "OUT">("OUT");
  const [visitorFilter, setVisitorFilter] = useState<"all" | "expected" | "inside" | "out">("all");
  const [registerOpen, setRegisterOpen] = useState(false);
  const [approvalSearch, setApprovalSearch] = useState("");
  const debouncedApprovalSearch = useDebouncedValue(approvalSearch, 300);
  const [visitorSearch, setVisitorSearch] = useState("");
  const debouncedVisitorSearch = useDebouncedValue(visitorSearch, 300);
  const [feedFilter, setFeedFilter] = useState<"all" | "entry" | "exit" | "alerts">("all");

  useEffect(() => {
    const next = parseGateTab(params.tab);
    if (next) setTab(next);
  }, [params.tab]);

  // #region agent log
  useEffect(() => {
    debugSessionLog({
      hypothesisId: "H2",
      location: "gate.tsx:scanDirection",
      message: "scanDirection state",
      data: { scanDirection },
    });
  }, [scanDirection]);
  // #endregion

  const pendingQ = useGatePasses(propertyId, ["PENDING_WARDEN", "PENDING_PARENT"]);
  const activeQ = useGatePasses(propertyId, ["APPROVED", "ACTIVE"]);
  const filteredPassesQ = useGatePasses(propertyId, [...APPROVAL_STATUSES[approvalFilter]]);
  const eventsQ = useGateEventsFeed(propertyId);
  const visitorsQ = useVisitors(propertyId);

  const decideMut = useMutation({
    mutationFn: async (v: { pass_id: string; decision: "APPROVED" | "REJECTED" }) => {
      if (!userId) throw new Error(t("warden.gateScreen.notAuthenticated"));
      return decideGatePass({ ...v, userId });
    },
    onSuccess: () => {
      toast.show({
        variant: "success",
        label: t("warden.gateScreen.updated"),
        description: t("warden.gateScreen.decisionRecorded"),
      });
      qc.invalidateQueries({ queryKey: ["gate-passes"] });
    },
    onError: (e) =>
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description: (e as Error).message,
      }),
  });

  const visitorMut = useMutation({
    mutationFn: async (v: { visitor_id: string; direction: "IN" | "OUT" }) => {
      if (!userId) throw new Error(t("warden.gateScreen.notAuthenticated"));
      return checkVisitor({ ...v, userId });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["visitors"] });
      qc.invalidateQueries({ queryKey: ["gate-events"] });
    },
    onError: (e) =>
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description: (e as Error).message,
      }),
  });

  const manualScanMut = useMutation({
    mutationFn: async (v: { passId: string; token: string }) => {
      if (!userId) throw new Error(t("warden.gateScreen.notAuthenticated"));
      return scanGatePass({ pass_id: v.passId, token: v.token, direction: scanDirection, userId });
    },
    onSuccess: () => {
      toast.show({
        variant: "success",
        label: t("warden.gateScreen.scanned"),
        description:
          scanDirection === "OUT"
            ? t("warden.gateScreen.checkedOut")
            : t("warden.gateScreen.checkedIn"),
      });
      qc.invalidateQueries({ queryKey: ["gate-events"] });
      qc.invalidateQueries({ queryKey: ["gate-passes"] });
    },
    onError: (e) =>
      toast.show({
        variant: "danger",
        label: t("warden.gateScreen.scanError"),
        description: (e as Error).message,
      }),
  });

  // KPIs
  const visitorsToday = useMemo(
    () => (visitorsQ.data ?? []).filter((v) =>
      (v.expected_at?.slice(0, 10) === TODAY) ||
      (v.checked_in_at?.slice(0, 10) === TODAY) ||
      (v.created_at?.slice(0, 10) === TODAY && v.status !== "REJECTED" && v.status !== "CANCELLED"),
    ),
    [visitorsQ.data],
  );
  const insideVisitors = useMemo(
    () => (visitorsQ.data ?? []).filter((v) => v.status === "CHECKED_IN"),
    [visitorsQ.data],
  );
  const entriesToday = useMemo(
    () => (eventsQ.data ?? []).filter((e) => e.direction === "IN" && e.event_at.slice(0, 10) === TODAY).length,
    [eventsQ.data],
  );

  // Filtered lists
  const approvalsList = useMemo(() => {
    const list = (filteredPassesQ.data ?? []) as GatePassWithStudent[];
    const q = debouncedApprovalSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) =>
      (p.students?.full_name ?? "").toLowerCase().includes(q) ||
      (roomOf(p.students?.allocations) ?? "").includes(q),
    );
  }, [filteredPassesQ.data, debouncedApprovalSearch]);

  const visitorsList = useMemo(() => {
    let list = visitorsQ.data ?? [];
    if (visitorFilter === "expected") list = list.filter((v) => v.expected_at?.slice(0, 10) === TODAY);
    else if (visitorFilter === "inside") list = insideVisitors;
    else if (visitorFilter === "out") list = list.filter((v) => v.status === "CHECKED_OUT");
    const q = debouncedVisitorSearch.trim().toLowerCase();
    if (q) list = list.filter((v) => v.name.toLowerCase().includes(q) || v.phone.includes(q));
    return list;
  }, [visitorsQ.data, visitorFilter, debouncedVisitorSearch, insideVisitors]);

  const feedList = useMemo(() => {
    let list = eventsQ.data ?? [];
    if (feedFilter === "entry") list = list.filter((e) => e.direction === "IN");
    else if (feedFilter === "exit") list = list.filter((e) => e.direction === "OUT");
    else if (feedFilter === "alerts") list = list.filter((e) => e.is_late);
    return list;
  }, [eventsQ.data, feedFilter]);

  return (
    <WardenScreenChrome>
      {/* KPI strip */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, gap: 10 }}
        className="flex-none border-b border-border bg-card"
      >
        {[
          { label: t("warden.gateScreen.pending"), value: pendingQ.data?.length ?? 0, color: colors.warning, bg: colors.warningSoft, tab: "approvals" as const },
          { label: t("warden.visitorsToday"), value: visitorsToday.length, color: colors.info, bg: colors.infoSoft, tab: "visitors" as const },
          { label: t("warden.gateScreen.insideNow"), value: insideVisitors.length, color: colors.success, bg: colors.successSoft, tab: "visitors" as const },
          { label: t("warden.gateScreen.entriesToday"), value: entriesToday, color: colors.primary, bg: colors.primarySoft, tab: "feed" as const },
        ].map(({ label, value, color, bg, tab: t }) => (
          <Pressable
            key={label}
            onPress={() => setTab(t)}
            accessibilityRole="button"
            className="min-w-22.5 items-center rounded-2xl px-4 py-3"
            style={{ backgroundColor: bg }}
          >
            <Text style={{ color, fontSize: 24, fontWeight: "700" }}>{value}</Text>
            <Text style={{ color, fontSize: 10, fontWeight: "500" }}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Tab bar */}
      <GateTabBar
        tab={tab}
        onChange={setTab}
        pendingCount={pendingQ.data?.length}
      />

      {/* Tab content */}
      {tab === "approvals" && (
        <View className="flex-1">
          {/* Filter row */}
          <View className="border-b border-border bg-card">
            <View className="flex-row items-center gap-2 px-4 py-2">
              <Search size={14} color={colors.mutedForeground} strokeWidth={1.8} />
              <TextInput
                className="flex-1 text-sm text-foreground"
                placeholder={t("warden.gateScreen.searchApprovals")}
                placeholderTextColor={colors.mutedForeground}
                value={approvalSearch}
                onChangeText={setApprovalSearch}
              />
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 10, gap: 8 }}
            >
              {(["PENDING", "APPROVED", "REJECTED", "EXPIRED"] as ApprovalFilter[]).map((f) => (
                <Pressable
                  key={f}
                  onPress={() => setApprovalFilter(f)}
                  className="min-h-11 justify-center rounded-full border px-3"
                  style={{
                    backgroundColor: approvalFilter === f ? colors.primary : "transparent",
                    borderColor: approvalFilter === f ? colors.primary : colors.border,
                  }}
                >
                  <Text style={{ color: approvalFilter === f ? colors.primaryForeground : colors.mutedForeground, fontSize: 12 }}>
                    {f === "PENDING"
                      ? t("warden.gateScreen.pendingCount", { count: pendingQ.data?.length ?? 0 })
                      : t(`warden.gateScreen.status.${f}`)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          {filteredPassesQ.isLoading ? (
            <View className="flex-1 pt-3">
              <WardenGateListSkeleton rows={4} />
            </View>
          ) : (
            <FlatList
              data={approvalsList}
              keyExtractor={(p) => p.id}
              contentContainerStyle={{ paddingTop: 12, paddingBottom: 100 }}
              renderItem={({ item: p, index }) => (
                <GatePassCard
                  pass={p}
                  index={index}
                  showActions={approvalFilter === "PENDING"}
                  onApprove={
                    approvalFilter === "PENDING"
                      ? () => decideMut.mutate({ pass_id: p.id, decision: "APPROVED" })
                      : undefined
                  }
                  onReject={
                    approvalFilter === "PENDING"
                      ? () =>
                          Alert.alert(
                            t("warden.gateScreen.rejectConfirmTitle"),
                            t("warden.gateScreen.rejectConfirmBody"),
                            [
                              { text: t("common.cancel"), style: "cancel" },
                              {
                                text: t("warden.gateScreen.reject"),
                                style: "destructive",
                                onPress: () =>
                                  decideMut.mutate({ pass_id: p.id, decision: "REJECTED" }),
                              },
                            ],
                          )
                      : undefined
                  }
                  isPending={decideMut.isPending}
                />
              )}
              ListEmptyComponent={
                <EmptyState
                  title={
                    debouncedApprovalSearch.trim()
                      ? t("warden.gateScreen.noSearchPasses")
                      : approvalFilter === "PENDING"
                      ? t("warden.gateScreen.noPending")
                      : t("warden.gateScreen.noStatusPasses", {
                          status: t(`warden.gateScreen.status.${approvalFilter}`),
                        })
                  }
                />
              }
            />
          )}
        </View>
      )}

      {tab === "scan" && (
        <KeyboardAwareScroll
          contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
        >
          {/* Direction toggle */}
          <View className="flex-row gap-2 mb-4">
            <Pressable
              onPress={() => setScanDirection("OUT")}
              className="min-h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border"
              style={{
                backgroundColor: scanDirection === "OUT" ? colors.warning : "transparent",
                borderColor: scanDirection === "OUT" ? colors.warning : colors.border,
              }}
            >
              <LogOut size={14} color={scanDirection === "OUT" ? colors.background : colors.foreground} strokeWidth={2} />
              <Text style={{ color: scanDirection === "OUT" ? colors.background : colors.foreground, fontSize: 13, fontWeight: "600" }}>
                {t("warden.gateScreen.checkOut")}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setScanDirection("IN")}
              className="min-h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border"
              style={{
                backgroundColor: scanDirection === "IN" ? colors.success : "transparent",
                borderColor: scanDirection === "IN" ? colors.success : colors.border,
              }}
            >
              <LogIn size={14} color={scanDirection === "IN" ? colors.background : colors.foreground} strokeWidth={2} />
              <Text style={{ color: scanDirection === "IN" ? colors.background : colors.foreground, fontSize: 13, fontWeight: "600" }}>
                {t("warden.gateScreen.checkIn")}
              </Text>
            </Pressable>
          </View>

          <QrCameraScanner
            direction={scanDirection}
            onDirectionChange={setScanDirection}
            userId={userId}
            onScanSuccess={() => {
              qc.invalidateQueries({ queryKey: ["gate-passes"] });
              qc.invalidateQueries({ queryKey: ["gate-events"] });
            }}
            onManualScan={(passId, token) =>
              manualScanMut.mutate({ passId, token })
            }
          />

          {/* Currently out */}
          <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mt-5 mb-3">
            {t("warden.gateScreen.currentlyOut", {
              count: (activeQ.data ?? []).filter((p) => p.status === "ACTIVE").length,
            })}
          </Text>
          {(activeQ.data ?? [])
            .filter((p) => p.status === "ACTIVE")
            .map((p, i) => (
              <GatePassCard key={p.id} pass={p} index={i} />
            ))}
          {!activeQ.isLoading && (activeQ.data ?? []).filter((p) => p.status === "ACTIVE").length === 0 && (
            <Text className="text-sm text-muted-foreground">{t("warden.gateScreen.nobodyOut")}</Text>
          )}
        </KeyboardAwareScroll>
      )}

      {tab === "visitors" && (
        <View className="flex-1">
          <View className="border-b border-border bg-card">
            <View className="flex-row items-center justify-between px-4 py-2 gap-2">
              <View className="flex-1 flex-row items-center gap-2 rounded-xl border border-border bg-background px-3 py-2">
                <Search size={14} color={colors.mutedForeground} strokeWidth={1.8} />
                <TextInput
                  className="flex-1 text-sm text-foreground"
                  placeholder={t("warden.gateScreen.searchVisitors")}
                  placeholderTextColor={colors.mutedForeground}
                  value={visitorSearch}
                  onChangeText={setVisitorSearch}
                />
              </View>
              <Pressable
                onPress={() => setRegisterOpen(true)}
                accessibilityRole="button"
                className="min-h-11 flex-row items-center gap-1.5 rounded-xl bg-primary px-3"
              >
                <UserPlus size={14} color={colors.primaryForeground} strokeWidth={2} />
                <Text className="text-xs font-semibold text-primary-foreground">
                  {t("warden.gateScreen.register")}
                </Text>
              </Pressable>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 10, gap: 8 }}
            >
              {(["all", "expected", "inside", "out"] as const).map((f) => (
                <Pressable
                  key={f}
                  onPress={() => setVisitorFilter(f)}
                  className="min-h-11 justify-center rounded-full border px-3"
                  style={{
                    backgroundColor: visitorFilter === f ? colors.primary : "transparent",
                    borderColor: visitorFilter === f ? colors.primary : colors.border,
                  }}
                >
                  <Text style={{ color: visitorFilter === f ? colors.primaryForeground : colors.mutedForeground, fontSize: 12 }}>
                    {f === "all"
                      ? t("warden.gateScreen.all")
                      : f === "expected"
                      ? t("warden.gateScreen.expectedToday")
                      : f === "inside"
                      ? t("warden.gateScreen.inside")
                      : t("warden.gateScreen.checkedOutFilter")}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>

          {visitorsQ.isLoading ? (
            <View className="flex-1 pt-3">
              <WardenGateListSkeleton rows={4} />
            </View>
          ) : (
            <FlatList
              data={visitorsList}
              keyExtractor={(v) => v.id}
              contentContainerStyle={{ paddingTop: 12, paddingBottom: 100 }}
              renderItem={({ item: v, index }) => (
                <VisitorCard
                  visitor={v}
                  index={index}
                  onCheckIn={() => visitorMut.mutate({ visitor_id: v.id, direction: "IN" })}
                  onCheckOut={() => visitorMut.mutate({ visitor_id: v.id, direction: "OUT" })}
                />
              )}
              ListEmptyComponent={<EmptyState title={t("warden.gateScreen.noVisitors")} />}
            />
          )}
        </View>
      )}

      {tab === "feed" && (
        <View className="flex-1">
          <View className="flex-row items-end gap-2 border-b border-border bg-card px-4 py-3">
            <WardenFilterSelect
              label={t("warden.gateScreen.activityFilter")}
              value={feedFilter}
              onChange={(v) =>
                setFeedFilter(v as "all" | "entry" | "exit" | "alerts")
              }
              options={[
                { value: "all", label: t("warden.gateScreen.feedAll") },
                { value: "entry", label: t("warden.gateScreen.feedEntry") },
                { value: "exit", label: t("warden.gateScreen.feedExit") },
                { value: "alerts", label: t("warden.gateScreen.feedAlerts") },
              ]}
              className="min-w-0 flex-1"
            />
            <Pressable
              onPress={() => eventsQ.refetch()}
              accessibilityRole="button"
              accessibilityLabel={t("warden.gateScreen.refresh")}
              className="mb-0.5 min-h-11 flex-row items-center gap-1 rounded-xl border border-border px-3"
            >
              <RefreshCw size={12} color={colors.mutedForeground} strokeWidth={1.8} />
              <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>
                {t("warden.gateScreen.refresh")}
              </Text>
            </Pressable>
          </View>

          {eventsQ.isLoading ? (
            <View className="flex-1 pt-3">
              <WardenGateListSkeleton rows={5} />
            </View>
          ) : feedList.length === 0 ? (
            <EmptyState
              title={
                feedFilter !== "all"
                  ? t("warden.gateScreen.noFeedMatch")
                  : t("warden.gateScreen.noFeedYet")
              }
            />
          ) : (
            <ScrollView
              contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
              showsVerticalScrollIndicator={false}
            >
              <View className="mb-2 flex-row items-center justify-between px-1">
                <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("warden.gateScreen.activityList")}
                </Text>
                <Text className="text-xs text-muted-foreground">
                  {t("warden.gateScreen.activityCount", { count: feedList.length })}
                </Text>
              </View>
              <View className="overflow-hidden rounded-2xl border border-border bg-card">
                {feedList.map((event, index) => (
                  <FeedRow
                    key={event.id}
                    event={event}
                    index={index}
                    isLast={index === feedList.length - 1}
                  />
                ))}
              </View>
            </ScrollView>
          )}
        </View>
      )}

      {registerOpen && (
        <RegisterVisitorModal
          propertyId={propertyId}
          userId={userId}
          onClose={() => setRegisterOpen(false)}
        />
      )}
    </WardenScreenChrome>
  );
}
