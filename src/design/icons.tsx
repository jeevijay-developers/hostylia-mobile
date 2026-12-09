/**
 * Platform icons: SF Symbols on iOS, Material Symbols on Android, Lucide on
 * web (and as the fallback while the Android symbol font loads).
 *
 * - `<AppIcon name="bell" />` for icons inside screens and headers.
 * - `tabIcon("home")` for NativeTabs. Spread it on the trigger icon:
 *   `<NativeTabs.Trigger.Icon {...tabIcon("home")} />`. NativeTabs accepts
 *   `sf` (iOS, default + selected) together with `md` (Android Material
 *   Symbol, rendered to an image by expo-symbols); checked against
 *   `expo-router/build/native-tabs/common/elements.d.ts`.
 *
 * Names are typed: `SFSymbol` (sf-symbols-typescript) and `AndroidSymbol`
 * (expo-symbols' Material Symbols catalogue), so a typo fails the build.
 * Lucide stays the cross-platform default inside content (status icons in
 * `src/theme/status.ts`); use this for chrome (tabs, header, toolbars).
 */
import { SymbolView, type AndroidSymbol, type SFSymbol } from "expo-symbols";
import {
  BadgeCheck,
  Bell,
  Building2,
  ChevronRight,
  CircleUser,
  ClipboardList,
  CreditCard,
  DoorOpen,
  FileText,
  House,
  IndianRupee,
  LayoutGrid,
  ListChecks,
  ListFilter,
  MessageSquareWarning,
  MessagesSquare,
  Plus,
  QrCode,
  Search,
  Settings,
  Undo2,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react-native";
import { Platform } from "react-native";

type IconSpec = {
  /** iOS outline (unselected / in-content). */
  sf: SFSymbol;
  /** iOS filled (selected tab). */
  sfSelected: SFSymbol;
  /** Android Material Symbol. */
  md: AndroidSymbol;
  /** Web + loading fallback. */
  lucide: LucideIcon;
};

export const APP_ICONS = {
  /* Tabs (V2-PLAN §4) */
  home: { sf: "house", sfSelected: "house.fill", md: "home", lucide: House },
  fees: {
    sf: "indianrupeesign.circle",
    sfSelected: "indianrupeesign.circle.fill",
    md: "payments",
    lucide: IndianRupee,
  },
  gatePass: { sf: "qrcode", sfSelected: "qrcode", md: "qr_code_2", lucide: QrCode },
  mess: { sf: "fork.knife", sfSelected: "fork.knife", md: "restaurant", lucide: UtensilsCrossed },
  complaints: {
    sf: "exclamationmark.bubble",
    sfSelected: "exclamationmark.bubble.fill",
    md: "report_problem",
    lucide: MessageSquareWarning,
  },
  brief: {
    sf: "list.bullet.clipboard",
    sfSelected: "list.bullet.clipboard.fill",
    md: "assignment",
    lucide: ClipboardList,
  },
  students: { sf: "person.2", sfSelected: "person.2.fill", md: "groups", lucide: Users },
  attendance: { sf: "checklist", sfSelected: "checklist", md: "fact_check", lucide: ListChecks },
  gate: {
    sf: "door.left.hand.open",
    sfSelected: "door.left.hand.open",
    md: "sensor_door",
    lucide: DoorOpen,
  },
  dashboard: {
    sf: "square.grid.2x2",
    sfSelected: "square.grid.2x2.fill",
    md: "dashboard",
    lucide: LayoutGrid,
  },
  approvals: {
    sf: "checkmark.seal",
    sfSelected: "checkmark.seal.fill",
    md: "approval",
    lucide: BadgeCheck,
  },
  operations: { sf: "building.2", sfSelected: "building.2.fill", md: "apartment", lucide: Building2 },
  finance: {
    sf: "wallet.bifold",
    sfSelected: "wallet.bifold.fill",
    md: "account_balance_wallet",
    lucide: Wallet,
  },
  payments: { sf: "creditcard", sfSelected: "creditcard.fill", md: "payments", lucide: CreditCard },
  invoices: { sf: "doc.text", sfSelected: "doc.text.fill", md: "receipt_long", lucide: FileText },
  refunds: {
    sf: "arrow.uturn.backward.circle",
    sfSelected: "arrow.uturn.backward.circle.fill",
    md: "currency_exchange",
    lucide: Undo2,
  },
  chat: {
    sf: "bubble.left.and.bubble.right",
    sfSelected: "bubble.left.and.bubble.right.fill",
    md: "forum",
    lucide: MessagesSquare,
  },
  /* Chrome */
  bell: { sf: "bell", sfSelected: "bell.fill", md: "notifications", lucide: Bell },
  profile: {
    sf: "person.crop.circle",
    sfSelected: "person.crop.circle.fill",
    md: "account_circle",
    lucide: CircleUser,
  },
  settings: { sf: "gearshape", sfSelected: "gearshape.fill", md: "settings", lucide: Settings },
  chevronRight: { sf: "chevron.right", sfSelected: "chevron.right", md: "chevron_right", lucide: ChevronRight },
  close: { sf: "xmark", sfSelected: "xmark", md: "close", lucide: X },
  search: { sf: "magnifyingglass", sfSelected: "magnifyingglass", md: "search", lucide: Search },
  add: { sf: "plus", sfSelected: "plus", md: "add", lucide: Plus },
  filter: {
    sf: "line.3.horizontal.decrease.circle",
    sfSelected: "line.3.horizontal.decrease.circle.fill",
    md: "filter_list",
    lucide: ListFilter,
  },
} as const satisfies Record<string, IconSpec>;

export type AppIconName = keyof typeof APP_ICONS;

export type AppIconProps = {
  name: AppIconName;
  /** Point size. Default 22. */
  size?: number;
  /** Token colour (from `useCSSColor` / `useToneColors`). */
  color: string;
  /** Use the filled iOS variant. */
  isSelected?: boolean;
  /** Icons are decorative by default; label the BUTTON, not the icon. */
  accessibilityLabel?: string;
};

export function AppIcon({ name, size = 22, color, isSelected = false, accessibilityLabel }: AppIconProps) {
  const spec: IconSpec = APP_ICONS[name];
  const Fallback = spec.lucide;
  const fallback = <Fallback size={size} color={color} strokeWidth={2} />;

  if (Platform.OS === "web") return fallback;

  return (
    <SymbolView
      name={{ ios: isSelected ? spec.sfSelected : spec.sf, android: spec.md }}
      size={size}
      tintColor={color}
      fallback={fallback}
      accessible={accessibilityLabel !== undefined}
      accessibilityLabel={accessibilityLabel}
    />
  );
}

/** NativeTabs trigger icon props: SF Symbol pair on iOS, Material Symbol on Android. */
export function tabIcon(name: AppIconName): {
  sf: { default: SFSymbol; selected: SFSymbol };
  md: AndroidSymbol;
} {
  const spec: IconSpec = APP_ICONS[name];
  return { sf: { default: spec.sf, selected: spec.sfSelected }, md: spec.md };
}
