/**
 * Complaint categories & help (Phase 2; web student.complaints.categories.tsx
 * + student.complaints.help.tsx), pushed inside the Complaints tab Stack:
 * `/student/complaints/help`.
 *
 * - The hostel's categories with what each covers, its default priority and
 *   target time; a tap opens the form with that category (when the student
 *   may raise complaints). "Not sure?" points at the catch-all category.
 * - Help shortcuts (web HostelHelpScreen): Raise a complaint (only with
 *   `complaints` edit; web swaps in "Categories", which is already the next
 *   section here), My complaints (back to the tab root), Contact hostel
 *   (scrolls to the office card and moves screen-reader focus there).
 * - FAQ (web HelpFaq), answers follow the student's write access.
 * - Helpful resources (web HelpResources): Notices, Gate pass rules (opens
 *   the Gate Pass rules sheet in place), Mess & meals, Fees & payments, each
 *   shown only when the student may view that module.
 * - Hostel office phone / email (call / mail), last as on web.
 * Glass look (2026-12): ambient ground, frosted cards; the native header stays.
 */
import { useRouter } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import {
  CircleAlert,
  ClipboardList,
  Headset,
  LayoutGrid,
  Megaphone,
  MessageSquarePlus,
  ShieldCheck,
  Utensils,
  Wallet,
} from "lucide-react-native";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AccessibilityInfo, StyleSheet, Text, View, type ScrollView } from "react-native";

import {
  AmbientGround,
  BannerImage,
  EmptyState,
  FrostCard,
  GlassIconWell,
  GlassSectionTitle,
  ListRow,
  ListSeparator,
  Reveal,
  Screen,
  SkeletonListRow,
  useGlassInk,
  useGlassToneGlyph,
} from "@/design";
import { categoryHint, ComplaintFaq, OfficeContactCard, OtherCategoryHint } from "@/features/complaints/components";
import { GatePassRulesSheet } from "@/features/gate-pass/components";
import { categoryVisual, findOtherCategory } from "@/features/complaints/model";
import { useComplaintCategories } from "@/features/complaints/queries";
import { useStudentPermissions } from "@/features/permissions/student";
import { StudentKycGate } from "@/features/student/kyc/components";
import { studentStack, studentTab } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";
import { useShellNavigate } from "@/lib/shell-navigation";
import { HELP_BANNER } from "@/theme/banners";
import type { StatusTone } from "@/theme/status";

type HelpLink = {
  key: string;
  icon: LucideIcon;
  tone: StatusTone;
  title: string;
  description: string;
  onPress: () => void;
};

/** One shortcut tile (web HelpShortcutTile): icon, title, one-line hint. */
function ShortcutTile({ link }: { link: HelpLink }) {
  const ink = useGlassInk();
  const glyph = useGlassToneGlyph(link.tone);
  return (
    <FrostCard
      radius={20}
      onPress={link.onPress}
      style={styles.tile}
      accessibilityLabel={link.title}
      accessibilityHint={link.description}
    >
      <GlassIconWell icon={link.icon} color={glyph.color} fill={glyph.fill} size={40} iconSize={22} />
      <Text style={[styles.tileTitle, ink.title]} numberOfLines={2} maxFontSizeMultiplier={1.3}>
        {link.title}
      </Text>
      <Text style={[styles.tileBody, ink.muted]} numberOfLines={3} maxFontSizeMultiplier={1.3}>
        {link.description}
      </Text>
    </FrostCard>
  );
}

/** A tone-tinted glass well for a list row's leading slot. */
function RowWell({ icon, tone }: { icon: LucideIcon; tone: StatusTone }) {
  const glyph = useGlassToneGlyph(tone);
  return <GlassIconWell icon={icon} color={glyph.color} fill={glyph.fill} size={40} iconSize={22} />;
}

function ComplaintHelpScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const ink = useGlassInk();
  const shellNavigate = useShellNavigate();
  const student = useStudentSelf();
  const propertyId = student.data?.property_id ?? null;
  const permissions = useStudentPermissions();
  const canWrite = !permissions.isLoading && permissions.can("complaints", "edit");
  const categories = useComplaintCategories(propertyId);
  const list = useMemo(() => categories.data ?? [], [categories.data]);
  const other = findOtherCategory(list);

  const scrollRef = useRef<ScrollView>(null);
  const contactHeaderRef = useRef<View>(null);
  const contactY = useRef(0);
  const [isRulesOpen, setRulesOpen] = useState(false);

  const showContact = () => {
    scrollRef.current?.scrollTo({ y: Math.max(contactY.current - 12, 0), animated: false });
    const header = contactHeaderRef.current;
    if (header) AccessibilityInfo.sendAccessibilityEvent(header, "focus");
  };

  // Web: Raise (with write access) or Categories, My complaints, Contact.
  const shortcuts: HelpLink[] = [
    ...(canWrite
      ? [
          {
            key: "raise",
            icon: MessageSquarePlus,
            tone: "brand" as const,
            title: t("complaints.help.raiseTitle"),
            description: t("complaints.help.raiseBody"),
            onPress: () => router.push(studentStack.complaintNew),
          },
        ]
      : []),
    {
      key: "mine",
      icon: ClipboardList,
      tone: "warning",
      title: t("complaints.help.mineTitle"),
      description: t("complaints.help.mineBody"),
      onPress: () => router.dismissTo(studentTab.complaints),
    },
    {
      key: "contact",
      icon: Headset,
      tone: "info",
      title: t("complaints.help.contactShortcutTitle"),
      description: t("complaints.help.contactShortcutBody"),
      onPress: showContact,
    },
  ];

  // Web HelpResources: real student pages only, each behind its module's view permission.
  const canView = (m: "notices" | "gate_passes" | "mess" | "finance") =>
    !permissions.isLoading && permissions.can(m, "view");
  const resources: HelpLink[] = [
    ...(canView("notices")
      ? [
          {
            key: "notices",
            icon: Megaphone,
            tone: "brand" as const,
            title: t("complaints.help.resNoticesTitle"),
            description: t("complaints.help.resNoticesBody"),
            onPress: () => router.push(studentStack.notices),
          },
        ]
      : []),
    ...(canView("gate_passes")
      ? [
          {
            key: "gate-pass-rules",
            icon: ShieldCheck,
            tone: "success" as const,
            title: t("complaints.help.resGateTitle"),
            description: t("complaints.help.resGateBody"),
            onPress: () => setRulesOpen(true),
          },
        ]
      : []),
    ...(canView("mess")
      ? [
          {
            key: "mess",
            icon: Utensils,
            tone: "warning" as const,
            title: t("complaints.help.resMessTitle"),
            description: t("complaints.help.resMessBody"),
            onPress: () => shellNavigate(studentTab.mess),
          },
        ]
      : []),
    ...(canView("finance")
      ? [
          {
            key: "fees",
            icon: Wallet,
            tone: "info" as const,
            title: t("complaints.help.resFeesTitle"),
            description: t("complaints.help.resFeesBody"),
            onPress: () => shellNavigate(studentTab.fees),
          },
        ]
      : []),
  ];

  const openForm = (categoryId: string) =>
    router.push({ pathname: studentStack.complaintNew, params: { category: categoryId } });

  return (
    <AmbientGround>
      <Screen
        ref={scrollRef}
        className="bg-transparent"
        refreshing={categories.isRefetching}
        onRefresh={() => void categories.refetch()}
        contentClassName="gap-5"
      >
        <Reveal index={0}>
          <View className="gap-3">
            <BannerImage source={HELP_BANNER} />
            <Text style={[styles.heroTitle, ink.title]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
              {t("complaints.help.heroTitle")}
            </Text>
            <Text style={[styles.body, ink.muted]} maxFontSizeMultiplier={1.4}>
              {t("complaints.help.heroBody")}
            </Text>
            <View className="flex-row gap-3" accessibilityLabel={t("complaints.help.shortcutsLabel")}>
              {shortcuts.map((link) => (
                <ShortcutTile key={link.key} link={link} />
              ))}
            </View>
          </View>
        </Reveal>

        <Reveal index={1}>
          <View className="gap-3">
            <GlassSectionTitle>{t("complaints.help.categoriesTitle")}</GlassSectionTitle>
            <Text style={[styles.body, ink.muted]} maxFontSizeMultiplier={1.4}>
              {canWrite ? t("complaints.help.categoriesIntroWrite") : t("complaints.help.categoriesIntroView")}
            </Text>
            {categories.isLoading || (student.isLoading && !propertyId) ? (
              <FrostCard radius={22} style={styles.list} accessibilityLabel={t("common.loading")}>
                <SkeletonListRow />
                <SkeletonListRow />
                <SkeletonListRow />
              </FrostCard>
            ) : categories.isError ? (
              <FrostCard>
                <EmptyState
                  icon={CircleAlert}
                  tone="danger"
                  title={t("complaints.form.categoriesFailed")}
                  action={{ label: t("common.retry"), onPress: () => void categories.refetch() }}
                  isCompact
                />
              </FrostCard>
            ) : list.length === 0 ? (
              <FrostCard>
                <EmptyState
                  icon={LayoutGrid}
                  title={t("complaints.form.noCategoriesTitle")}
                  description={t("complaints.form.noCategoriesBody")}
                  isCompact
                />
              </FrostCard>
            ) : (
              <FrostCard radius={22} style={styles.list}>
                {list.map((c, i) => {
                  const visual = categoryVisual(c.name);
                  return (
                    <View key={c.id}>
                      {i > 0 ? <ListSeparator /> : null}
                      <ListRow
                        leading={<RowWell icon={visual.icon} tone={visual.tone} />}
                        className="bg-transparent"
                        title={c.name}
                        subtitle={c.description ?? undefined}
                        meta={categoryHint(c, t)}
                        onPress={canWrite ? () => openForm(c.id) : undefined}
                        accessibilityHint={canWrite ? t("complaints.help.categoryHint") : undefined}
                      />
                    </View>
                  );
                })}
              </FrostCard>
            )}
            {other ? (
              <OtherCategoryHint name={other.name} onPress={canWrite ? () => openForm(other.id) : undefined} />
            ) : null}
          </View>
        </Reveal>

        <Reveal index={2}>
          <View className="gap-3">
            <GlassSectionTitle>{t("complaints.faq.title")}</GlassSectionTitle>
            <ComplaintFaq propertyId={propertyId} canWrite={canWrite} />
          </View>
        </Reveal>

        {resources.length > 0 ? (
          <Reveal index={3}>
            <View className="gap-3">
              <GlassSectionTitle>{t("complaints.help.resourcesTitle")}</GlassSectionTitle>
              <FrostCard radius={22} style={styles.list}>
                {resources.map((link, i) => (
                  <View key={link.key}>
                    {i > 0 ? <ListSeparator /> : null}
                    <ListRow
                      leading={<RowWell icon={link.icon} tone={link.tone} />}
                      className="bg-transparent"
                      title={link.title}
                      subtitle={link.description}
                      onPress={link.onPress}
                    />
                  </View>
                ))}
              </FrostCard>
            </View>
          </Reveal>
        ) : null}

        <View
          onLayout={(e) => {
            contactY.current = e.nativeEvent.layout.y;
          }}
        >
          <Reveal index={4}>
            <View className="gap-3">
              <View ref={contactHeaderRef} accessible accessibilityRole="header" accessibilityLabel={t("complaints.help.contactTitle")}>
                <GlassSectionTitle>{t("complaints.help.contactTitle")}</GlassSectionTitle>
              </View>
              <OfficeContactCard propertyId={propertyId} />
            </View>
          </Reveal>
        </View>

        {canView("gate_passes") ? (
          <GatePassRulesSheet isOpen={isRulesOpen} onOpenChange={setRulesOpen} propertyId={propertyId} />
        ) : null}
      </Screen>
    </AmbientGround>
  );
}

/** Web gates complaints until KYC is verified (src/lib/kyc.ts): the screen never mounts. */
export default function ComplaintHelpRoute() {
  return (
    <StudentKycGate>
      <ComplaintHelpScreen />
    </StudentKycGate>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, minWidth: 0, minHeight: 112, gap: 8, padding: 14 },
  tileTitle: { fontSize: 12.4, lineHeight: 16 },
  tileBody: { fontSize: 10, lineHeight: 13.6 },
  heroTitle: { fontSize: 17.6, lineHeight: 22.4, letterSpacing: -0.2 },
  body: { fontSize: 12, lineHeight: 16 },
  list: { overflow: "hidden" },
});
