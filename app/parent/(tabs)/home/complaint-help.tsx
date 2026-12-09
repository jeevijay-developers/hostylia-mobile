/**
 * Complaint categories & help for a parent, pushed in the Home tab Stack:
 * `/parent/home/complaint-help`. Web has no parent help page; this is the
 * student Help trimmed to what a parent can act on.
 *
 * - How a complaint moves (raised → assigned → worked on → resolved, and
 *   that the child replies / reopens from their own app).
 * - The hostel's categories (what each covers, default priority, target
 *   time); a tap opens the form with that category when the parent may
 *   raise complaints (`can_create_complaints`). "Not sure?" → catch-all.
 * - Hostel office call / email (`properties_select_parent`), plus the
 *   Emergency contact sheet.
 * Needs `can_view_complaints` like the rest of the module (web).
 */
import { useRouter } from "expo-router";
import {
  CircleAlert,
  CircleCheck,
  LayoutGrid,
  MessageCircleQuestion,
  MessageSquarePlus,
  Siren,
  UserCheck,
  type LucideIcon,
} from "lucide-react-native";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Card,
  EmptyState,
  IconWell,
  ListRow,
  ListSeparator,
  Reveal,
  Screen,
  SectionHeader,
  SkeletonListRow,
  Text,
} from "@/design";
import { categoryHint, OfficeContactCard, OtherCategoryHint } from "@/features/complaints/components";
import { categoryVisual, findOtherCategory } from "@/features/complaints/model";
import { useComplaintCategories } from "@/features/complaints/queries";
import { childFirstName } from "@/features/parent/complaints";
import { ParentScopeGate } from "@/features/parent/ParentScopeGate";
import type { ParentChild } from "@/lib/parent";
import { parentStack } from "@/lib/routes";
import type { StatusTone } from "@/theme/status";

function ParentComplaintHelp({ child }: { child: ParentChild }) {
  const { t } = useTranslation();
  const router = useRouter();
  const name = childFirstName(child);
  const canRaise = child.can_create_complaints;
  const categories = useComplaintCategories(child.property_id);
  const list = useMemo(() => categories.data ?? [], [categories.data]);
  const other = findOtherCategory(list);

  const openForm = (categoryId: string) =>
    router.push({ pathname: parentStack.complaintNew, params: { category: categoryId } });

  const steps: Array<{ key: string; icon: LucideIcon; tone: StatusTone; title: string; body: string }> = [
    {
      key: "raise",
      icon: MessageSquarePlus,
      tone: "brand",
      title: t("parentComplaints.help.step1Title"),
      body: t("parentComplaints.help.step1Body", { name }),
    },
    {
      key: "assign",
      icon: UserCheck,
      tone: "info",
      title: t("parentComplaints.help.step2Title"),
      body: t("parentComplaints.help.step2Body"),
    },
    {
      key: "reply",
      icon: MessageCircleQuestion,
      tone: "warning",
      title: t("parentComplaints.help.step3Title"),
      body: t("parentComplaints.help.step3Body", { name }),
    },
    {
      key: "resolve",
      icon: CircleCheck,
      tone: "success",
      title: t("parentComplaints.help.step4Title"),
      body: t("parentComplaints.help.step4Body", { name }),
    },
  ];

  return (
    <Screen refreshing={categories.isRefetching} onRefresh={() => void categories.refetch()} contentClassName="gap-5">
      <Reveal index={0}>
        <View className="gap-2 px-1">
          <Text variant="title3" accessibilityRole="header">
            {t("parentComplaints.help.heroTitle")}
          </Text>
          <Text variant="subhead" color="muted">
            {t("parentComplaints.help.heroBody", { name })}
          </Text>
        </View>
      </Reveal>

      <Reveal index={1}>
        <View className="gap-3">
          <SectionHeader title={t("parentComplaints.help.howTitle")} />
          <Card padded={false} accessibilityRole="list">
            {steps.map((step, i) => (
              <View key={step.key}>
                {i > 0 ? <ListSeparator /> : null}
                <ListRow
                  leading={<IconWell icon={step.icon} tone={step.tone} size={40} />}
                  title={t("parentComplaints.help.stepTitle", { index: i + 1, title: step.title })}
                  subtitle={step.body}
                  isWrapping
                />
              </View>
            ))}
          </Card>
        </View>
      </Reveal>

      <Reveal index={2}>
        <View className="gap-3">
          <SectionHeader title={t("complaints.help.categoriesTitle")} />
          <Text variant="subhead" color="muted" className="px-1">
            {canRaise ? t("parentComplaints.help.categoriesIntroWrite") : t("parentComplaints.help.categoriesIntroView")}
          </Text>
          {categories.isLoading ? (
            <Card padded={false} accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
              <SkeletonListRow />
              <SkeletonListRow />
              <SkeletonListRow />
            </Card>
          ) : categories.isError ? (
            <Card>
              <EmptyState
                icon={CircleAlert}
                tone="danger"
                title={t("complaints.form.categoriesFailed")}
                action={{ label: t("common.retry"), onPress: () => void categories.refetch() }}
                isCompact
              />
            </Card>
          ) : list.length === 0 ? (
            <Card>
              <EmptyState
                icon={LayoutGrid}
                title={t("complaints.form.noCategoriesTitle")}
                description={t("complaints.form.noCategoriesBody")}
                isCompact
              />
            </Card>
          ) : (
            <Card padded={false}>
              {list.map((c, i) => {
                const visual = categoryVisual(c.name);
                return (
                  <View key={c.id}>
                    {i > 0 ? <ListSeparator /> : null}
                    <ListRow
                      leading={<IconWell icon={visual.icon} tone={visual.tone} size={40} />}
                      title={c.name}
                      subtitle={c.description ?? undefined}
                      meta={categoryHint(c, t)}
                      onPress={canRaise ? () => openForm(c.id) : undefined}
                      accessibilityHint={canRaise ? t("complaints.help.categoryHint") : undefined}
                    />
                  </View>
                );
              })}
            </Card>
          )}
          {other ? (
            <OtherCategoryHint name={other.name} onPress={canRaise ? () => openForm(other.id) : undefined} />
          ) : null}
        </View>
      </Reveal>

      <Reveal index={3}>
        <View className="gap-3">
          <SectionHeader title={t("complaints.help.contactTitle")} />
          <OfficeContactCard propertyId={child.property_id} />
          <Card padded={false}>
            <ListRow
              leading={<IconWell icon={Siren} tone="danger" size={40} />}
              title={t("parentHome.actions.emergency")}
              subtitle={t("parentComplaints.help.emergencyBody")}
              isWrapping
              onPress={() => router.push(parentStack.emergency)}
            />
          </Card>
        </View>
      </Reveal>
    </Screen>
  );
}

export default function ParentComplaintHelpRoute() {
  return (
    <ParentScopeGate requireFlag="can_view_complaints">
      {(child) => <ParentComplaintHelp key={child.student_id} child={child} />}
    </ParentScopeGate>
  );
}
