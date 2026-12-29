/**
 * Student Profile building blocks (web ProfileSectionCard, ProfileHeaderCard,
 * EditingLockedNote, the status pill and the photo viewer), on the design
 * primitives: solid cards, colour + icon + text status, ≥ 44 pt targets.
 */
import { Image } from "expo-image";
import {
  Archive,
  BadgeCheck,
  Camera,
  CircleCheck,
  CircleHelp,
  CircleX,
  DoorOpen,
  Hourglass,
  Lock,
  LogOut,
  Pencil,
  X,
  type LucideIcon,
} from "lucide-react-native";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useInsetSurface, Avatar, Button, Card, IconWell, Text, TonePill } from "@/design";
import { useAquaFill } from "@/design/glass/GlowButton";
import { useAvatarUrl } from "@/lib/avatar";
import { useOnGlass } from "@/theme/glass-ground";
import type { StatusTone } from "@/theme/status";
import { mediaOverlay } from "@/theme/tokens";
import { useCSSColor, useGlassUi } from "@/theme/use-theme-colors";

import { studentStatus, type StudentStatus } from "./model";

// ─── Status ─────────────────────────────────────────────────────────────────

export const STUDENT_STATUS_VISUAL: Readonly<Record<StudentStatus, { tone: StatusTone; icon: LucideIcon }>> = {
  ACTIVE: { tone: "success", icon: CircleCheck },
  APPLICANT: { tone: "info", icon: Hourglass },
  VERIFIED: { tone: "info", icon: BadgeCheck },
  NOTICE_GIVEN: { tone: "warning", icon: LogOut },
  MOVED_OUT: { tone: "neutral", icon: DoorOpen },
  ARCHIVED: { tone: "neutral", icon: Archive },
  REJECTED: { tone: "danger", icon: CircleX },
};

export function StudentStatusPill({ status, size = "sm" }: { status: string; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  const known = studentStatus(status);
  const visual = known ? STUDENT_STATUS_VISUAL[known] : { tone: "neutral" as const, icon: CircleHelp };
  return (
    <TonePill
      tone={visual.tone}
      icon={visual.icon}
      size={size}
      label={known ? t(`profile.status.${known}`) : status.replace(/_/g, " ").toLowerCase()}
    />
  );
}

// ─── Section card ───────────────────────────────────────────────────────────

export function ProfileSectionCard({
  icon,
  tone = "brand",
  title,
  summary,
  editLabel,
  onEdit,
  children,
}: {
  icon: LucideIcon;
  tone?: StatusTone;
  title: string;
  summary?: string;
  /** Spoken label of the Edit button ("Edit address"). */
  editLabel?: string;
  /** Omitted when the hostel turned profile editing off (web). */
  onEdit?: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Card padded={false}>
      <View className="flex-row items-center gap-3 px-4 pb-2 pt-4">
        <IconWell icon={icon} tone={tone} size={36} />
        <View className="min-w-0 flex-1">
          <Text variant="headline" accessibilityRole="header" numberOfLines={2}>
            {title}
          </Text>
          {summary ? (
            <Text variant="footnote" color="muted" numberOfLines={2}>
              {summary}
            </Text>
          ) : null}
        </View>
        {onEdit ? (
          <Button
            label={t("profile.edit")}
            icon={Pencil}
            variant="secondary"
            size="sm"
            accessibilityLabel={editLabel}
            onPress={onEdit}
          />
        ) : null}
      </View>
      {children}
    </Card>
  );
}

export interface InfoItem {
  key: string;
  icon: LucideIcon;
  label: string;
  /** Text, a node (pill), or null for "Not added". */
  value: ReactNode;
  /** Spoken value when `value` is a node. */
  a11yValue?: string;
  /** Tap action (call, copy …) with its hint. */
  onPress?: () => void;
  accessibilityHint?: string;
  trailing?: ReactNode;
  /**
   * What `trailing` says, already translated ("Locked", "Verified"). The row
   * is one accessibility element, so without it the pill is never heard.
   */
  trailingA11y?: string;
}

/** Label / value rows inside a section card, hairline-separated. */
export function InfoRows({ items }: { items: readonly InfoItem[] }) {
  const { t } = useTranslation();
  const muted = useCSSColor("mutedForeground");
  const separator = useCSSColor("separator");
  return (
    <View className="pb-1">
      {items.map((item, index) => {
        const isEmpty = item.value === null || item.value === undefined || item.value === "";
        const spoken = isEmpty ? t("profile.notAdded") : typeof item.value === "string" ? item.value : (item.a11yValue ?? "");
        const rowLabel = [`${item.label}, ${spoken}`, item.trailingA11y].filter(Boolean).join(", ");
        const content = (
          <View className="flex-row items-center gap-3 px-4 py-3" style={{ minHeight: 52 }}>
            <item.icon size={18} color={muted} strokeWidth={1.9} />
            <View className="min-w-0 flex-1 gap-0.5">
              <Text variant="footnote" color="muted">
                {item.label}
              </Text>
              {isEmpty ? (
                <Text variant="body" color="muted">
                  {t("profile.notAdded")}
                </Text>
              ) : typeof item.value === "string" ? (
                <Text variant="body" color={item.onPress ? "primary" : "default"} selectable={!item.onPress}>
                  {item.value}
                </Text>
              ) : (
                item.value
              )}
            </View>
            {item.trailing}
          </View>
        );
        return (
          <Fragment key={item.key}>
            {index > 0 ? (
              <View style={{ height: StyleSheet.hairlineWidth, marginLeft: 46, backgroundColor: separator }} />
            ) : null}
            {item.onPress && !isEmpty ? (
              <Pressable
                onPress={item.onPress}
                accessibilityRole="button"
                accessibilityLabel={rowLabel}
                accessibilityHint={item.accessibilityHint}
                className="active:opacity-70"
              >
                {content}
              </Pressable>
            ) : (
              <View accessible accessibilityLabel={rowLabel}>
                {content}
              </View>
            )}
          </Fragment>
        );
      })}
    </View>
  );
}

/** Web EditingLockedNote: why the Edit buttons are missing. */
export function EditingLockedNote() {
  const { t } = useTranslation();
  const muted = useCSSColor("mutedForeground");
  const inset = useInsetSurface();
  return (
    <View
      className="flex-row items-start gap-2 rounded-2xl border border-border bg-surface-secondary px-3 py-3"
      style={inset.box}
      accessible
      accessibilityLabel={t("profile.editingLocked")}
    >
      <Lock size={16} color={muted} strokeWidth={2} />
      <Text variant="footnote" color="muted" className="min-w-0 flex-1">
        {t("profile.editingLocked")}
      </Text>
    </View>
  );
}

// ─── Photo ──────────────────────────────────────────────────────────────────

/** Large avatar with the camera badge (opens the photo actions) and an upload veil. */
export function ProfileAvatar({
  name,
  path,
  isBusy,
  onPress,
}: {
  name: string;
  path: string | null;
  isBusy: boolean;
  onPress?: () => void;
}) {
  const { t } = useTranslation();
  const uri = useAvatarUrl(path);
  const onPrimary = useCSSColor("primaryForeground");
  const isGlass = useOnGlass();
  const c = useGlassUi();
  const aqua = useAquaFill();
  const avatar = <Avatar name={name} uri={uri} cacheKey={path} size="xl" isDecorative />;
  return (
    <View style={{ width: 88, height: 88 }}>
      {avatar}
      {isBusy ? (
        <View
          className="absolute inset-0 items-center justify-center rounded-full"
          style={{ backgroundColor: mediaOverlay.scrimSoft }}
          accessibilityLabel={t("profile.photo.uploading")}
          accessibilityRole="progressbar"
        >
          <ActivityIndicator color={mediaOverlay.foreground} />
        </View>
      ) : null}
      {onPress ? (
        <Pressable
          onPress={onPress}
          disabled={isBusy}
          accessibilityRole="button"
          accessibilityLabel={t("profile.photo.options")}
          hitSlop={6}
          className="absolute items-center justify-center rounded-full border-2 border-card bg-primary active:opacity-80"
          style={[
            { right: -6, bottom: -6, width: 44, height: 44 },
            isGlass && { backgroundColor: aqua, borderColor: c.groundTop },
          ]}
        >
          <Camera size={18} color={isGlass ? c.buttonInk : onPrimary} strokeWidth={2.2} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Full-screen view of the profile photo (web "View photo" dialog). */
export function ProfilePhotoViewer({
  isOpen,
  onClose,
  path,
  name,
}: {
  isOpen: boolean;
  onClose: () => void;
  path: string | null;
  name: string;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const uri = useAvatarUrl(isOpen ? path : null);
  return (
    <Modal visible={isOpen} animationType="none" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: mediaOverlay.backdrop }}>
        {uri ? (
          <Image
            source={{ uri, cacheKey: path ?? undefined }}
            contentFit="contain"
            style={{ flex: 1 }}
            accessible
            accessibilityLabel={t("profile.photo.viewA11y", { name })}
          />
        ) : (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={mediaOverlay.foreground} />
          </View>
        )}
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          className="absolute items-center justify-center rounded-full active:opacity-70"
          style={{ top: insets.top + 8, right: 16, width: 44, height: 44, backgroundColor: mediaOverlay.scrim }}
        >
          <X size={22} color={mediaOverlay.foreground} strokeWidth={2.2} />
        </Pressable>
      </View>
    </Modal>
  );
}
