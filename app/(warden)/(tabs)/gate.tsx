/**
 * Warden Gate — approvals, QR camera scan (expo-camera), manual scan fallback,
 * visitors (register/check-in/check-out), and live feed.
 * Mirrors web warden.gate.tsx adapted for React Native.
 * QR payload: {id: passId, t: token} — SHA-256 validated client-side by
 * warden-mutations.scanGatePass (same algorithm as web operations.functions.ts).
 */
import { useMemo, useRef, useState } from "react";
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

// ── Tab button ────────────────────────────────────────────────────────────────

function TabBtn({
  label,
  active,
  badge,
  onPress,
}: {
  label: string;
  active: boolean;
  badge?: number;
  onPress: () => void;
}) {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      className="min-h-11 flex-row items-center gap-1 border-b-2 px-3"
      style={{ borderBottomColor: active ? colors.warning : "transparent" }}
    >
      <Text
        style={{
          color: active ? colors.warning : colors.mutedForeground,
          fontSize: 13,
          fontWeight: active ? "600" : "400",
        }}
      >
        {label}
      </Text>
      {badge !== undefined && badge > 0 && (
        <View
          className="h-4.5 min-w-4.5 items-center justify-center rounded-full px-1"
          style={{ backgroundColor: colors.warning }}
        >
          <Text style={{ color: colors.background, fontSize: 10, fontWeight: "700" }}>{badge}</Text>
        </View>
      )}
    </Pressable>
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
            {room ? ` · Room ${room}` : ""}
          </Text>
          <Text className="text-xs text-muted-foreground mt-1">{pass.reason}</Text>
          <View className="flex-row items-center gap-1.5 mt-1.5">
            <Clock size={11} color={colors.warning} strokeWidth={1.8} />
            <Text className="text-xs text-muted-foreground">
              Out: {new Date(pass.out_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
            </Text>
          </View>
          <View className="flex-row items-center gap-1.5 mt-0.5">
            <LogIn size={11} color={colors.success} strokeWidth={1.8} />
            <Text className="text-xs text-muted-foreground">
              In: {new Date(pass.expected_in_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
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
              <Text className="text-xs font-medium text-foreground">Details</Text>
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
                <Text style={{ color: colors.destructive, fontSize: 12, fontWeight: "600" }}>Reject</Text>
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
                <Text style={{ color: colors.background, fontSize: 12, fontWeight: "600" }}>Approve</Text>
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
            Host: {visitor.students?.full_name ?? "—"}
            {room ? ` · Room ${room}` : ""}
          </Text>
          {visitor.expected_at && (
            <Text className="text-xs text-muted-foreground mt-0.5">
              Expected: {new Date(visitor.expected_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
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
              <Text style={{ color: colors.background, fontSize: 12, fontWeight: "600" }}>Check IN</Text>
            </Pressable>
          )}
          {onCheckOut && visitor.status === "CHECKED_IN" && (
            <Pressable
              onPress={onCheckOut}
              accessibilityRole="button"
              className="min-h-11 flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border border-border"
            >
              <LogOut size={13} color={colors.foreground} strokeWidth={2} />
              <Text className="text-sm font-medium text-foreground">Check OUT</Text>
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
  userId,
  onScanSuccess,
  onManualScan,
}: {
  direction: "IN" | "OUT";
  userId: string | null;
  onScanSuccess: () => void;
  onManualScan: (passId: string, token: string) => void;
}) {
  const colors = useThemeColors();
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
      setScanMessage("Not a Hostylia gate pass QR.");
      return;
    }

    if (!payload.id || !payload.t) {
      setScanState("error");
      setScanMessage("Not a Hostylia gate pass QR.");
      return;
    }

    if (!userId) {
      setScanState("error");
      setScanMessage("Not authenticated.");
      return;
    }

    try {
      await scanGatePass({ pass_id: payload.id, token: payload.t, direction, userId });
      setScanState("success");
      setScanMessage(`Checked ${direction === "OUT" ? "out" : "in"} successfully.`);
      onScanSuccess();
    } catch (e) {
      setScanState("error");
      setScanMessage((e as Error).message ?? "Scan failed.");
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
                Alert.alert("Camera Permission", "Allow camera access to scan QR codes.");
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
          <Text style={{ color: colors.primary, fontSize: 15, fontWeight: "600" }}>Scan QR Code</Text>
        </Pressable>
      )}

      {scanState === "validating" && (
        <View className="items-center justify-center py-8 gap-3">
          <ActivityIndicator color={colors.primary} size="large" />
          <Text className="text-sm text-muted-foreground">Validating pass…</Text>
        </View>
      )}

      {scanState === "success" && (
        <View className="rounded-2xl bg-success/10 border border-success/30 p-4 items-center gap-2">
          <Text style={{ color: colors.success, fontSize: 15, fontWeight: "700" }}>✓ {scanMessage}</Text>
          <Pressable onPress={reset} accessibilityRole="button">
            <Text style={{ color: colors.success, fontSize: 13, textDecorationLine: "underline" }}>Scan another</Text>
          </Pressable>
        </View>
      )}

      {scanState === "error" && (
        <View className="rounded-2xl bg-destructive/10 border border-destructive/30 p-4 gap-2">
          <Text style={{ color: colors.destructive, fontSize: 13, fontWeight: "600" }}>Scan failed</Text>
          <Text style={{ color: colors.destructive, fontSize: 12 }}>{scanMessage}</Text>
          <Pressable onPress={reset} accessibilityRole="button">
            <Text style={{ color: colors.destructive, fontSize: 12, textDecorationLine: "underline" }}>Try again</Text>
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
                Point at a Hostylia gate pass QR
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
              onPress={() => { /* direction managed by parent */ }}
              accessibilityRole="button"
              className="rounded-full px-5 py-2"
              style={{ backgroundColor: direction === "OUT" ? colors.warning : "rgba(0,0,0,0.5)" }}
            >
              <Text style={{ color: "#fff", fontWeight: "600" }}>Check OUT</Text>
            </Pressable>
            <Pressable
              onPress={() => { /* direction managed by parent */ }}
              accessibilityRole="button"
              className="rounded-full px-5 py-2"
              style={{ backgroundColor: direction === "IN" ? colors.success : "rgba(0,0,0,0.5)" }}
            >
              <Text style={{ color: "#fff", fontWeight: "600" }}>Check IN</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Manual fallback */}
      <View className="rounded-2xl border border-border bg-default/40 p-4 gap-3">
        <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Or enter manually
        </Text>
        <KeyboardAwareField>
          {({ onFocus }) => (
            <TextInput
              className="rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-foreground"
              placeholder="Pass ID (UUID)"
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
              placeholder="QR token"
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
            Manual Scan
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
  const colors = useThemeColors();
  const qc = useQueryClient();
  const studentsQ = useStudentsInProperty(propertyId);
  const [hostId, setHostId] = useState("");
  const [hostSearch, setHostSearch] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [purpose, setPurpose] = useState("");

  const filteredStudents = useMemo(() => {
    const q = hostSearch.trim().toLowerCase();
    if (!q) return (studentsQ.data ?? []).slice(0, 20);
    return (studentsQ.data ?? []).filter((s) => s.full_name.toLowerCase().includes(q)).slice(0, 20);
  }, [studentsQ.data, hostSearch]);

  const selectedStudent = (studentsQ.data ?? []).find((s) => s.id === hostId);

  const registerMut = useMutation({
    mutationFn: async () => {
      if (!hostId) throw new Error("Select a host student");
      if (name.trim().length < 2) throw new Error("Name too short");
      if (phone.trim().length < 6) throw new Error("Invalid phone number");
      if (purpose.trim().length < 2) throw new Error("Purpose too short");
      await createVisitor({ host_student_id: hostId, name: name.trim(), phone: phone.trim(), purpose: purpose.trim() });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["visitors"] });
      Alert.alert("Registered", "Visitor registered successfully.");
      onClose();
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAwareView>
      <View className="flex-1 bg-background">
        <View className="flex-row items-center justify-between border-b border-border bg-card px-4 py-4">
          <Text className="text-base font-bold text-foreground">Register Visitor</Text>
          <Pressable onPress={onClose} accessibilityRole="button">
            <X size={20} color={colors.mutedForeground} strokeWidth={1.8} />
          </Pressable>
        </View>

        <KeyboardAwareScroll
          contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
        >
          {/* Host student picker */}
          <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
            Host Student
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
                      placeholder="Search students…"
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
                      <Text className="text-xs text-muted-foreground">No students found.</Text>
                    </View>
                  }
                />
              </View>
            </>
          )}

          <FormField label="Visitor Name" value={name} onChange={setName} placeholder="Full name" />
          <FormField label="Phone" value={phone} onChange={setPhone} placeholder="10-digit phone" keyboardType="phone-pad" />
          <FormField label="Purpose" value={purpose} onChange={setPurpose} placeholder="e.g. Meeting, delivery" />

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
              <Text className="text-sm font-semibold text-primary-foreground">Register Visitor</Text>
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

// ── Feed Event Card ───────────────────────────────────────────────────────────

function FeedCard({ event, index }: { event: GateEventRow; index: number }) {
  const colors = useThemeColors();
  const { bg, fg } = avatarBgFg(index, colors);
  const isVisitor = !!event.visitors;
  const name = event.students?.full_name ?? event.visitors?.name ?? "—";
  const room = roomOf(event.students?.allocations) ?? roomOf(event.visitors?.students?.allocations);
  const hostName = isVisitor ? event.visitors?.students?.full_name : undefined;
  const isIn = event.direction === "IN";

  return (
    <View className="mx-4 mb-2 rounded-2xl border border-border bg-card p-3.5">
      <View className="flex-row items-start gap-3">
        <View className="h-9 w-9 rounded-full items-center justify-center" style={{ backgroundColor: bg }}>
          <Text style={{ color: fg, fontSize: 11, fontWeight: "700" }}>{initials(name)}</Text>
        </View>
        <View className="flex-1 min-w-0">
          <View className="flex-row items-center gap-1.5 mb-0.5">
            <View
              className="rounded-full px-2 py-0.5"
              style={{ backgroundColor: isIn ? colors.successSoft : colors.muted }}
            >
              <Text style={{ color: isIn ? colors.success : colors.mutedForeground, fontSize: 10, fontWeight: "700" }}>
                {event.direction}
              </Text>
            </View>
            <Text className="text-sm font-medium text-foreground" numberOfLines={1}>{name}</Text>
            {event.is_late && (
              <View className="rounded-full bg-destructive/15 px-1.5 py-0.5">
                <Text style={{ color: colors.destructive, fontSize: 10, fontWeight: "700" }}>LATE</Text>
              </View>
            )}
          </View>
          {(hostName || room) && (
            <Text className="text-xs text-muted-foreground" numberOfLines={1}>
              {hostName ? `Host: ${hostName}` : ""}
              {hostName && room ? " · " : ""}
              {room ? `Room ${room}` : ""}
            </Text>
          )}
          <Text className="text-xs text-muted-foreground mt-0.5">
            {new Date(event.event_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
          </Text>
        </View>
      </View>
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

export default function WardenGateScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const qc = useQueryClient();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const propQ = useMyStaffProperty(userId);
  const propertyId = propQ.data ?? null;

  const [tab, setTab] = useState<"approvals" | "scan" | "visitors" | "feed">("approvals");
  const [approvalFilter, setApprovalFilter] = useState<ApprovalFilter>("PENDING");
  const [scanDirection, setScanDirection] = useState<"IN" | "OUT">("OUT");
  const [visitorFilter, setVisitorFilter] = useState<"all" | "expected" | "inside" | "out">("all");
  const [registerOpen, setRegisterOpen] = useState(false);
  const [approvalSearch, setApprovalSearch] = useState("");
  const [visitorSearch, setVisitorSearch] = useState("");
  const [feedFilter, setFeedFilter] = useState<"all" | "entry" | "exit" | "alerts">("all");

  const pendingQ = useGatePasses(propertyId, ["PENDING_WARDEN", "PENDING_PARENT"]);
  const activeQ = useGatePasses(propertyId, ["APPROVED", "ACTIVE"]);
  const filteredPassesQ = useGatePasses(propertyId, [...APPROVAL_STATUSES[approvalFilter]]);
  const eventsQ = useGateEventsFeed(propertyId);
  const visitorsQ = useVisitors(propertyId);

  const decideMut = useMutation({
    mutationFn: async (v: { pass_id: string; decision: "APPROVED" | "REJECTED" }) => {
      if (!userId) throw new Error("Not authenticated");
      return decideGatePass({ ...v, userId });
    },
    onSuccess: () => {
      Alert.alert("Updated", "Gate pass decision recorded.");
      qc.invalidateQueries({ queryKey: ["gate-passes"] });
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const visitorMut = useMutation({
    mutationFn: async (v: { visitor_id: string; direction: "IN" | "OUT" }) => {
      if (!userId) throw new Error("Not authenticated");
      return checkVisitor({ ...v, userId });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["visitors"] });
      qc.invalidateQueries({ queryKey: ["gate-events"] });
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const manualScanMut = useMutation({
    mutationFn: async (v: { passId: string; token: string }) => {
      if (!userId) throw new Error("Not authenticated");
      return scanGatePass({ pass_id: v.passId, token: v.token, direction: scanDirection, userId });
    },
    onSuccess: () => {
      Alert.alert("Scanned", `Checked ${scanDirection === "OUT" ? "out" : "in"} successfully.`);
      qc.invalidateQueries({ queryKey: ["gate-events"] });
      qc.invalidateQueries({ queryKey: ["gate-passes"] });
    },
    onError: (e) => Alert.alert("Scan Error", (e as Error).message),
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
    const q = approvalSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) =>
      (p.students?.full_name ?? "").toLowerCase().includes(q) ||
      (roomOf(p.students?.allocations) ?? "").includes(q),
    );
  }, [filteredPassesQ.data, approvalSearch]);

  const visitorsList = useMemo(() => {
    let list = visitorsQ.data ?? [];
    if (visitorFilter === "expected") list = list.filter((v) => v.expected_at?.slice(0, 10) === TODAY);
    else if (visitorFilter === "inside") list = insideVisitors;
    else if (visitorFilter === "out") list = list.filter((v) => v.status === "CHECKED_OUT");
    const q = visitorSearch.trim().toLowerCase();
    if (q) list = list.filter((v) => v.name.toLowerCase().includes(q) || v.phone.includes(q));
    return list;
  }, [visitorsQ.data, visitorFilter, visitorSearch, insideVisitors]);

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
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16 }}
        className="flex-none border-b border-border bg-card"
      >
        <TabBtn label={t("warden.gateScreen.approvals")} active={tab === "approvals"} badge={pendingQ.data?.length} onPress={() => setTab("approvals")} />
        <TabBtn label={t("warden.gateScreen.scanner")} active={tab === "scan"} onPress={() => setTab("scan")} />
        <TabBtn label={t("warden.gateScreen.visitors")} active={tab === "visitors"} onPress={() => setTab("visitors")} />
        <TabBtn label={t("warden.gateScreen.activity")} active={tab === "feed"} onPress={() => setTab("feed")} />
      </ScrollView>

      {/* Tab content */}
      {tab === "approvals" && (
        <View className="flex-1">
          {/* Filter row */}
          <View className="border-b border-border bg-card">
            <View className="flex-row items-center gap-2 px-4 py-2">
              <Search size={14} color={colors.mutedForeground} strokeWidth={1.8} />
              <TextInput
                className="flex-1 text-sm text-foreground"
                placeholder="Search by student or room…"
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
                    {f === "PENDING" ? `Pending (${pendingQ.data?.length ?? 0})` : f}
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
                          Alert.alert("Reject", "Are you sure you want to reject this gate pass?", [
                            { text: "Cancel", style: "cancel" },
                            { text: "Reject", style: "destructive", onPress: () => decideMut.mutate({ pass_id: p.id, decision: "REJECTED" }) },
                          ])
                      : undefined
                  }
                  isPending={decideMut.isPending}
                />
              )}
              ListEmptyComponent={
                <EmptyState
                  title={
                    approvalSearch.trim()
                      ? "No passes match your search"
                      : approvalFilter === "PENDING"
                      ? "No pending approvals"
                      : `No ${approvalFilter.toLowerCase()} passes`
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
                Check OUT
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
                Check IN
              </Text>
            </Pressable>
          </View>

          <QrCameraScanner
            direction={scanDirection}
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
            Currently Out ({(activeQ.data ?? []).filter((p) => p.status === "ACTIVE").length})
          </Text>
          {(activeQ.data ?? [])
            .filter((p) => p.status === "ACTIVE")
            .map((p, i) => (
              <GatePassCard key={p.id} pass={p} index={i} />
            ))}
          {!activeQ.isLoading && (activeQ.data ?? []).filter((p) => p.status === "ACTIVE").length === 0 && (
            <Text className="text-sm text-muted-foreground">No one is currently out.</Text>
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
                  placeholder="Search visitors…"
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
                <Text className="text-xs font-semibold text-primary-foreground">Register</Text>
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
                    {f === "all" ? "All" : f === "expected" ? "Expected Today" : f === "inside" ? "Inside" : "Checked Out"}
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
              ListEmptyComponent={<EmptyState title="No visitors found" />}
            />
          )}
        </View>
      )}

      {tab === "feed" && (
        <View className="flex-1">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}
            className="flex-none border-b border-border bg-card"
          >
            {(["all", "entry", "exit", "alerts"] as const).map((f) => (
              <Pressable
                key={f}
                onPress={() => setFeedFilter(f)}
                className="min-h-11 justify-center rounded-full border px-3"
                style={{
                  backgroundColor: feedFilter === f ? colors.primary : "transparent",
                  borderColor: feedFilter === f ? colors.primary : colors.border,
                }}
              >
                <Text style={{ color: feedFilter === f ? colors.primaryForeground : colors.mutedForeground, fontSize: 12 }}>
                  {f.charAt(0).toUpperCase() + f.slice(1)}
                </Text>
              </Pressable>
            ))}
            <Pressable
              onPress={() => eventsQ.refetch()}
              className="min-h-11 flex-row items-center gap-1 rounded-full border px-3"
              style={{ borderColor: colors.border }}
            >
              <RefreshCw size={12} color={colors.mutedForeground} strokeWidth={1.8} />
              <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Refresh</Text>
            </Pressable>
          </ScrollView>

          {eventsQ.isLoading ? (
            <View className="flex-1 pt-3">
              <WardenGateListSkeleton rows={5} />
            </View>
          ) : (
            <FlatList
              data={feedList}
              keyExtractor={(e) => e.id}
              contentContainerStyle={{ paddingTop: 12, paddingBottom: 100 }}
              renderItem={({ item: e, index }) => <FeedCard event={e} index={index} />}
              ListEmptyComponent={
                <EmptyState
                  title={feedFilter !== "all" ? "No activity matches filter" : "No live activity yet"}
                />
              }
            />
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
