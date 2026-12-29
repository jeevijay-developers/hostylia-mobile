/**
 * Native Stack header chrome for the role shells (V2-PLAN §4 "Header", §5 "Shell").
 *
 * Two presets, both coloured from the resolved theme (tokens, never hex):
 * - `useLargeTitleScreenOptions()`: a tab root whose ROOT view is a scroll
 *   view. iOS: native large title, transparent header with content scrolling
 *   under it; on iOS 26 the system draws the Liquid Glass scroll-edge effect,
 *   older iOS gets the system chrome blur. Android: an opaque Material top
 *   app bar (title start-aligned, no elevation line).
 *   The screen's scroll view MUST set `contentInsetAdjustmentBehavior="automatic"`
 *   (`Screen` and `KeyboardAwareScroll` do), or content starts under the header.
 * - `useScrollEdgeScreenOptions()`: a PUSHED screen whose every state
 *   (loading, error, content) lives in one root scroll view with
 *   `contentInsetAdjustmentBehavior="automatic"`. iOS: small title,
 *   transparent header with content scrolling under it (iOS 26 Liquid Glass
 *   scroll-edge effect; older iOS the system chrome blur). Android: the
 *   opaque Material top app bar (native-stack cannot blur on Android, and a
 *   see-through bar without blur reads worse than a solid one).
 * - `useInlineScreenOptions()`: pushed screens and tab roots with a fixed
 *   toolbar above a list (search, filters, segments), or with a
 *   non-scrolling loading / empty / form state. Opaque on both platforms,
 *   so non-scrolling content never sits under the bar.
 *
 * - `useGlassPushedScreenOptions()`: a pushed STUDENT screen. The same header
 *   as the Profile hub ("‹ Title": glass back button, big title) over the
 *   ambient ground; the screen wraps itself in `AmbientGround`.
 *
 * - `useProfileSheetOptions()`: the Profile & Settings form sheet route.
 *
 * Header content per §4: avatar top-left (Profile & Settings sheet), the title,
 * the notifications bell with an unread badge on the right.
 */
import { useQuery } from "@tanstack/react-query";
import { useRouter, type Href } from "expo-router";
import type { NativeStackHeaderProps, NativeStackNavigationOptions } from "expo-router/native-stack";
import type { ReactNode } from "react";
import { X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { StorageAvatar } from "@/design/Avatar";
import { GlassCircleButton } from "@/design/glass/GlassCircleButton";
import { GlassHeaderRow } from "@/design/glass/GlassHeaders";
import { hasLiquidGlass } from "@/design/GlassSurface";
import { haptics } from "@/design/haptics";
import { AppIcon } from "@/design/icons";
import { Text } from "@/design/Text";
import { useWorkspace } from "@/features/auth/use-workspace";
import { useUnreadNotificationCount } from "@/lib/notifications";
import {
  accountantStack,
  adminStack,
  parentStack,
  sharedRoutes,
  wardenStack,
} from "@/lib/routes";
import { supabase } from "@/lib/supabase";
import { GlassGroundContext, useOnGlass } from "@/theme/glass-ground";
import { MIN_TOUCH_TARGET } from "@/theme/tokens";
import { useCSSColor, useGlassUi, useNavColors } from "@/theme/use-theme-colors";

import { AdminPropertyPill } from "./AdminPropertyPill";

// ─── Screen option presets ──────────────────────────────────────────────────

/**
 * How a page opens and closes: it slides in from the right over the previous
 * one (iOS native; the same eased slide on Android, where the platform
 * default differs per OS version). Never springs or bounces.
 */
export const PUSH_ANIMATION = Platform.OS === "android" ? "ios_from_right" : "default";

function useBaseOptions(): NativeStackNavigationOptions {
  const nav = useNavColors();
  const background = useCSSColor("background");
  return {
    headerTintColor: nav.headerTint,
    headerTitleStyle: { color: nav.headerTitle },
    headerTitleAlign: "left",
    headerShadowVisible: false,
    headerBackButtonDisplayMode: "minimal",
    contentStyle: { backgroundColor: background },
    animation: PUSH_ANIMATION,
  };
}

/** Opaque header: pushed screens and fixed-toolbar tab roots. */
export function useInlineScreenOptions(): NativeStackNavigationOptions {
  const nav = useNavColors();
  const base = useBaseOptions();
  return {
    ...base,
    headerLargeTitleEnabled: false,
    headerTransparent: false,
    headerStyle: { backgroundColor: nav.headerBackground },
  };
}

/** The header of a pushed student screen: like `GlassScreenHeader`, but fixed above the content. */
function GlassStackHeader({ back, options, route, navigation }: NativeStackHeaderProps) {
  const insets = useSafeAreaInsets();
  const canGoBack = back !== undefined;
  return (
    <GlassGroundContext.Provider value>
      <View style={{ paddingTop: insets.top, paddingHorizontal: 16 }}>
        <GlassHeaderRow
          title={options.title ?? route.name}
          left={options.headerLeft?.({ canGoBack })}
          onBack={canGoBack ? () => navigation.goBack() : undefined}
          right={options.headerRight?.({ canGoBack })}
        />
      </View>
    </GlassGroundContext.Provider>
  );
}

/** Pushed student screen: glass header on the ambient ground, on both platforms. */
export function useGlassPushedScreenOptions(): NativeStackNavigationOptions {
  const c = useGlassUi();
  const base = useBaseOptions();
  return {
    ...base,
    headerShown: true,
    headerTransparent: false,
    header: (props) => <GlassStackHeader {...props} />,
    contentStyle: { backgroundColor: c.groundTop },
  };
}

/** Root screens shared by all roles: `native` options, or the glass ones on a student's ground. */
export function useSharedScreenOptions(native: NativeStackNavigationOptions): NativeStackNavigationOptions {
  const glass = useGlassPushedScreenOptions();
  return useOnGlass() ? glass : native;
}

/** Pushed scroll-view screen: iOS glass scroll-edge header; Android opaque bar. */
export function useScrollEdgeScreenOptions(): NativeStackNavigationOptions {
  const base = useBaseOptions();
  const inline = useInlineScreenOptions();
  if (Platform.OS !== "ios") return inline;
  return {
    ...base,
    headerLargeTitleEnabled: false,
    headerTransparent: true,
    // iOS 26 draws the glass scroll-edge effect itself; a blur on top would double it.
    headerBlurEffect: hasLiquidGlass ? undefined : "systemChromeMaterial",
    headerStyle: { backgroundColor: "transparent" },
  };
}

/** iOS large title over scrolling content; Android Material top app bar. */
export function useLargeTitleScreenOptions(): NativeStackNavigationOptions {
  const nav = useNavColors();
  const base = useBaseOptions();
  const inline = useInlineScreenOptions();
  if (Platform.OS !== "ios") return inline;
  return {
    ...base,
    headerLargeTitleEnabled: true,
    headerTransparent: true,
    // iOS 26 draws the glass scroll-edge effect itself; a blur on top would double it.
    headerBlurEffect: hasLiquidGlass ? undefined : "systemChromeMaterial",
    headerLargeStyle: { backgroundColor: "transparent" },
    headerLargeTitleShadowVisible: false,
    headerLargeTitleStyle: { color: nav.headerTitle },
  };
}

/**
 * The Profile & Settings sheet route (`/<role>/settings`): a native form
 * sheet with a grabber. iOS 26 draws it as a Liquid Glass sheet (the content
 * background stays transparent so the glass shows; rows sit on solid cards),
 * older iOS a system sheet, Android a Material bottom sheet. Android gets a
 * single full-height detent: a scroll view inside a partial-height Android
 * sheet cannot reach its last rows until the sheet is dragged up.
 */
export function useProfileSheetOptions(): NativeStackNavigationOptions {
  const background = useCSSColor("background");
  return {
    presentation: "formSheet",
    headerShown: false,
    sheetGrabberVisible: true,
    sheetAllowedDetents: Platform.OS === "android" ? [1] : [0.75, 1],
    sheetInitialDetentIndex: 0,
    sheetExpandsWhenScrolledToEdge: true,
    contentStyle: { backgroundColor: hasLiquidGlass ? "transparent" : background },
  };
}

/**
 * A one-detent (full height) form sheet with a pinned action footer: the
 * notification priming sheet. A single detent keeps the footer on screen on
 * both platforms (a footer at the bottom of a taller-than-detent sheet would
 * sit below the fold at a partial detent).
 */
export function useActionSheetOptions(): NativeStackNavigationOptions {
  const background = useCSSColor("background");
  return {
    presentation: "formSheet",
    headerShown: false,
    sheetGrabberVisible: true,
    sheetAllowedDetents: [1],
    sheetInitialDetentIndex: 0,
    contentStyle: { backgroundColor: hasLiquidGlass ? "transparent" : background },
  };
}

// ─── Header buttons ─────────────────────────────────────────────────────────

function HeaderPressable({
  onPress,
  accessibilityLabel,
  children,
}: {
  onPress: () => void;
  accessibilityLabel: string;
  children: ReactNode;
}) {
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={4}
      className="items-center justify-center rounded-full"
      style={{ minWidth: MIN_TOUCH_TARGET, minHeight: MIN_TOUCH_TARGET }}
    >
      {children}
    </Pressable>
  );
}

/** Top-left avatar. Opens the role's Profile & Settings sheet (`href`). */
export function HeaderAvatarButton({
  name,
  photoPath,
  href,
}: {
  name: string | null | undefined;
  photoPath: string | null | undefined;
  href: Href;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  return (
    <HeaderPressable onPress={() => router.push(href)} accessibilityLabel={t("shell.openProfile")}>
      <StorageAvatar path={photoPath} name={name} size="sm" isDecorative />
    </HeaderPressable>
  );
}

/** Profile name + photo for staff headers (RLS: own profile row). */
export function useMyProfileSummary() {
  const { userId } = useWorkspace();
  return useQuery({
    queryKey: ["profile-summary", userId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async () => {
      if (!userId) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select("full_name, avatar_path")
        .eq("id", userId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

/**
 * Header avatar from the user's own `profiles` row: Warden, Hostel Admin,
 * Accountant and Parent (whose photo is their own, not the child's).
 */
export function StaffHeaderAvatar({ href }: { href: Href }) {
  const profile = useMyProfileSummary();
  return (
    <HeaderAvatarButton
      name={profile.data?.full_name}
      photoPath={profile.data?.avatar_path}
      href={href}
    />
  );
}

/** Header close (X): a root overlay opened with nothing underneath (cold deep link). */
export function HeaderCloseButton({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const nav = useNavColors();
  if (useOnGlass()) {
    return <GlassCircleButton icon={X} onPress={onPress} accessibilityLabel={t("common.close")} />;
  }
  return (
    <HeaderPressable onPress={onPress} accessibilityLabel={t("common.close")}>
      <AppIcon name="close" size={22} color={nav.headerTint} />
    </HeaderPressable>
  );
}

/** Top-right bell with the unread count; opens the notifications inbox. */
export function HeaderBellButton() {
  const router = useRouter();
  const { t } = useTranslation();
  const nav = useNavColors();
  const unread = useUnreadNotificationCount();
  const label =
    unread > 0
      ? t("shell.notificationsUnread", { count: unread })
      : t("shell.notifications");
  return (
    <HeaderPressable onPress={() => router.push(sharedRoutes.notifications)} accessibilityLabel={label}>
      <AppIcon name="bell" size={22} color={nav.headerTint} />
      {unread > 0 ? (
        <View
          pointerEvents="none"
          className="absolute items-center justify-center rounded-full px-1"
          style={{
            top: 6,
            right: 4,
            minWidth: 18,
            height: 18,
            backgroundColor: nav.badgeBackground,
          }}
        >
          <Text
            variant="caption2"
            className="font-bold"
            style={{ color: nav.badgeText }}
            maxFontSizeMultiplier={1.2}
          >
            {unread > 9 ? "9+" : String(unread)}
          </Text>
        </View>
      ) : null}
    </HeaderPressable>
  );
}

// ─── Tab-root header (avatar · title · bell) ────────────────────────────────

export type HeaderPreset = "large" | "inline";

function useTabRootOptions(
  title: string,
  preset: HeaderPreset,
  renderAvatar: () => ReactNode,
  renderRight: () => ReactNode = () => <HeaderBellButton />,
): NativeStackNavigationOptions {
  const large = useLargeTitleScreenOptions();
  const inline = useInlineScreenOptions();
  return {
    ...(preset === "large" ? large : inline),
    title,
    headerLeft: renderAvatar,
    headerRight: renderRight,
  };
}

/** Warden tab root: staff avatar → Profile & Settings sheet, title, bell. */
export function useWardenTabRootOptions(
  title: string,
  preset: HeaderPreset = "large",
): NativeStackNavigationOptions {
  return useTabRootOptions(title, preset, () => <StaffHeaderAvatar href={wardenStack.settings} />);
}

/** Parent tab root: the parent's avatar → Profile & Settings sheet, title, bell. */
export function useParentTabRootOptions(
  title: string,
  preset: HeaderPreset = "large",
): NativeStackNavigationOptions {
  return useTabRootOptions(title, preset, () => <StaffHeaderAvatar href={parentStack.settings} />);
}

/**
 * Hostel Admin tab root: avatar → Profile & Settings sheet, title, then the
 * property-switcher pill and the bell. Only for screens inside the admin
 * shell (the pill reads the admin's active property).
 */
export function useAdminTabRootOptions(
  title: string,
  preset: HeaderPreset = "large",
): NativeStackNavigationOptions {
  return useTabRootOptions(
    title,
    preset,
    () => <StaffHeaderAvatar href={adminStack.settings} />,
    () => (
      <View className="flex-row items-center gap-1">
        <AdminPropertyPill />
        <HeaderBellButton />
      </View>
    ),
  );
}

/** Accountant tab root: avatar → Profile & Settings sheet, title, bell. */
export function useAccountantTabRootOptions(
  title: string,
  preset: HeaderPreset = "large",
): NativeStackNavigationOptions {
  return useTabRootOptions(title, preset, () => <StaffHeaderAvatar href={accountantStack.settings} />);
}
