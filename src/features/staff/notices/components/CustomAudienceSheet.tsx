/**
 * "Selected residents" picker (web CustomAudiencePicker): search the
 * property's current residents (ACTIVE / NOTICE_GIVEN) by name or admission
 * number and tick them, and (B7 only) add whole blocks with their resident
 * counts. Without B7 the contract fallback targets individual residents only,
 * which the sheet says. The selection is applied with Done; the composer
 * resolves it into the final recipient count.
 */
import { Building2, Check, CircleAlert, Info, SearchX, Users } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import {
  Banner,
  Button,
  ChoiceChip,
  cx,
  EmptyState,
  ListSeparator,
  Sheet,
  SheetScrollView,
  SkeletonListRow,
  Text,
} from "@/design";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { CapabilityStatus } from "@/lib/backend-capabilities";
import type { NoticeAudienceBlock, NoticeAudienceStudent } from "@/lib/db.pending";
import { useFormatters } from "@/lib/format";
import { MAX_CUSTOM_BLOCKS, MAX_CUSTOM_STUDENTS } from "@/schemas/notice";
import { useCSSColor } from "@/theme/use-theme-colors";

import { StudentSearchField } from "../../students/components/StudentSearchField";
import { readErrorKey, useNoticeAudienceBlocks, useNoticeAudienceSearch, type NoticesScope } from "../queries";

export function CustomAudienceSheet({
  isOpen,
  onOpenChange,
  scope,
  b7,
  students,
  blocks,
  onApply,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  scope: NoticesScope;
  b7: CapabilityStatus;
  students: readonly NoticeAudienceStudent[];
  blocks: readonly NoticeAudienceBlock[];
  onApply: (students: NoticeAudienceStudent[], blocks: NoticeAudienceBlock[]) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const onPrimary = useCSSColor("primaryForeground");
  const [draftStudents, setDraftStudents] = useState<NoticeAudienceStudent[]>([...students]);
  const [draftBlocks, setDraftBlocks] = useState<NoticeAudienceBlock[]>([...blocks]);
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const canUseBlocks = b7 === "available";
  const searchQ = useNoticeAudienceSearch(scope, b7, q, isOpen);
  const blocksQ = useNoticeAudienceBlocks(scope, b7, isOpen && canUseBlocks);

  useEffect(() => {
    if (!isOpen) return;
    setDraftStudents([...students]);
    setDraftBlocks([...blocks]);
    setSearch("");
  }, [isOpen, students, blocks]);

  const picked = new Set(draftStudents.map((s) => s.id));
  const pickedBlocks = new Set(draftBlocks.map((b) => b.id));
  const results = searchQ.data ?? [];
  const isStudentLimit = draftStudents.length >= MAX_CUSTOM_STUDENTS;
  const isBlockLimit = draftBlocks.length >= MAX_CUSTOM_BLOCKS;

  const toggleStudent = (s: NoticeAudienceStudent) => {
    setDraftStudents((cur) =>
      cur.some((x) => x.id === s.id) ? cur.filter((x) => x.id !== s.id) : isStudentLimit ? cur : [...cur, s],
    );
  };
  const toggleBlock = (b: NoticeAudienceBlock) => {
    setDraftBlocks((cur) =>
      cur.some((x) => x.id === b.id) ? cur.filter((x) => x.id !== b.id) : isBlockLimit ? cur : [...cur, b],
    );
  };

  let resultsBody;
  if (searchQ.isLoading) {
    resultsBody = (
      <View accessible accessibilityLabel={t("common.loading")}>
        <SkeletonListRow />
        <ListSeparator isInset />
        <SkeletonListRow />
      </View>
    );
  } else if (searchQ.isError) {
    resultsBody = (
      <EmptyState
        icon={CircleAlert}
        tone="danger"
        title={t(readErrorKey(searchQ.error, "staffNotices.errors.loadStudents"))}
        action={{ label: t("common.retry"), onPress: () => void searchQ.refetch() }}
        isCompact
      />
    );
  } else if (results.length === 0) {
    resultsBody = (
      <EmptyState
        icon={SearchX}
        title={q ? t("staffNotices.audiencePicker.noMatches") : t("staffNotices.audiencePicker.noResidents")}
        isCompact
      />
    );
  } else {
    resultsBody = results.map((s, i) => {
      const isOn = picked.has(s.id);
      const detail = [s.admissionNumber, s.blockName].filter(Boolean).join(" · ");
      return (
        <View key={s.id}>
          {i > 0 ? <ListSeparator isInset /> : null}
          <Pressable
            onPress={() => toggleStudent(s)}
            disabled={!isOn && isStudentLimit}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isOn, disabled: !isOn && isStudentLimit }}
            accessibilityLabel={detail ? `${s.fullName}, ${detail}` : s.fullName}
            className="flex-row items-center gap-3 px-4 py-3 active:opacity-70"
            style={{ minHeight: 52 }}
          >
            <View
              className={cx(
                "h-6 w-6 items-center justify-center rounded-md border",
                isOn ? "border-primary bg-primary" : "border-border bg-card",
              )}
            >
              {isOn ? <Check size={16} color={onPrimary} strokeWidth={3} /> : null}
            </View>
            <View className="min-w-0 flex-1">
              <Text variant="body" numberOfLines={1}>
                {s.fullName}
              </Text>
              {detail ? (
                <Text variant="footnote" color="muted" numberOfLines={1}>
                  {detail}
                </Text>
              ) : null}
            </View>
          </Pressable>
        </View>
      );
    });
  }

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("staffNotices.audiencePicker.title")}
      description={t("staffNotices.audiencePicker.body")}
      snapPoints={["92%"]}
      footer={
        <Button
          label={t("staffNotices.audiencePicker.done", { count: draftStudents.length + draftBlocks.length })}
          icon={Check}
          isFullWidth
          haptic="selection"
          onPress={() => {
            onApply(draftStudents, draftBlocks);
            onOpenChange(false);
          }}
        />
      }
    >
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        {!canUseBlocks ? (
          <Banner tone="info" icon={Info} description={t("staffNotices.audiencePicker.fallbackNote")} />
        ) : null}

        {draftStudents.length > 0 ? (
          <View className="gap-2">
            <Text variant="subhead" className="font-semibold" accessibilityRole="header">
              {t("staffNotices.audiencePicker.selected", { count: draftStudents.length })}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {draftStudents.map((s) => (
                <ChoiceChip
                  key={s.id}
                  label={s.fullName}
                  icon={Check}
                  isSelected
                  accessibilityHint={t("staffNotices.audiencePicker.removeHint")}
                  onPress={() => toggleStudent(s)}
                />
              ))}
            </View>
          </View>
        ) : null}

        {canUseBlocks ? (
          <View className="gap-2">
            <Text variant="subhead" className="font-semibold" accessibilityRole="header">
              {t("staffNotices.audiencePicker.blocks")}
            </Text>
            {blocksQ.isError ? (
              <Banner
                tone="warning"
                icon={CircleAlert}
                description={t(readErrorKey(blocksQ.error, "staffNotices.errors.loadBlocks"))}
                action={{ label: t("common.retry"), onPress: () => void blocksQ.refetch() }}
              />
            ) : (blocksQ.data ?? []).length === 0 && !blocksQ.isLoading ? (
              <Text variant="footnote" color="muted">
                {t("staffNotices.audiencePicker.noBlocks")}
              </Text>
            ) : (
              <View className="flex-row flex-wrap gap-2">
                {(blocksQ.data ?? []).map((b) => (
                  <ChoiceChip
                    key={b.id}
                    label={t("staffNotices.audiencePicker.blockChip", { name: b.name, count: fmt.count(b.studentCount) })}
                    icon={Building2}
                    isSelected={pickedBlocks.has(b.id)}
                    isDisabled={!pickedBlocks.has(b.id) && isBlockLimit}
                    onPress={() => toggleBlock(b)}
                  />
                ))}
              </View>
            )}
          </View>
        ) : null}

        <View className="gap-2">
          <Text variant="subhead" className="font-semibold" accessibilityRole="header">
            {t("staffNotices.audiencePicker.residents")}
          </Text>
          <StudentSearchField
            value={search}
            onChangeText={setSearch}
            placeholder={t("staffNotices.audiencePicker.searchPlaceholder")}
            accessibilityLabel={t("staffNotices.audiencePicker.searchLabel")}
            clearLabel={t("common.clear")}
          />
          {isStudentLimit ? (
            <Banner tone="warning" icon={Users} description={t("staffNotices.form.errors.tooManyStudents")} />
          ) : null}
          <View className="overflow-hidden rounded-2xl bg-card" style={{ borderCurve: "continuous" }}>
            {resultsBody}
          </View>
        </View>
      </SheetScrollView>
    </Sheet>
  );
}
