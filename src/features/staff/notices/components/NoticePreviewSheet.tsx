/**
 * Composer preview + confirm: the notice as residents will see it (category,
 * title, priority, message) and what will happen (audience with the resolved
 * recipient count, channels, when it goes out, expiry), then the one confirm
 * button (Publish now / Schedule / Save changes). The send happens only here.
 */
import { Send, type LucideIcon } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Banner, Button, Card, IconWell, KeyValueRow, Sheet, SheetScrollView, Text, TonePill } from "@/design";
import type { NoticeCategory, NoticePriority } from "@/schemas/notice";

import { CATEGORY_VISUAL } from "../model";
import { NoticePriorityPill } from "./NoticeBits";

export interface NoticePreviewRow {
  icon: LucideIcon;
  label: string;
  value: string;
}

export function NoticePreviewSheet({
  isOpen,
  onOpenChange,
  title,
  body,
  category,
  priority,
  rows,
  note,
  confirmLabel,
  confirmIcon = Send,
  isBusy,
  errorMessage,
  onConfirm,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: string;
  category: NoticeCategory;
  priority: NoticePriority;
  rows: readonly NoticePreviewRow[];
  note: string | null;
  confirmLabel: string;
  confirmIcon?: LucideIcon;
  isBusy: boolean;
  errorMessage: string | null;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const visual = CATEGORY_VISUAL[category];
  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!isBusy) onOpenChange(open);
      }}
      title={t("staffNotices.preview.title")}
      description={t("staffNotices.preview.body")}
      hasCloseButton={!isBusy}
      snapPoints={["90%"]}
      footer={
        <View className="gap-3">
          {errorMessage ? <Banner tone="danger" description={errorMessage} /> : null}
          <Button
            label={confirmLabel}
            icon={confirmIcon}
            size="lg"
            isFullWidth
            haptic="impact"
            isLoading={isBusy}
            isDisabled={isBusy}
            onPress={onConfirm}
          />
        </View>
      }
    >
      <SheetScrollView contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        <Card className="gap-3 p-4" surface="secondary">
          <View className="flex-row items-start gap-3">
            <IconWell icon={visual.icon} tone={visual.tone} size={40} />
            <View className="min-w-0 flex-1 gap-1.5">
              <Text variant="headline">{title}</Text>
              <View className="flex-row flex-wrap gap-1.5">
                <TonePill tone="neutral" icon={visual.icon} label={t(`staffNotices.category.${category}`)} size="sm" />
                {priority !== "NORMAL" ? <NoticePriorityPill priority={priority} size="sm" /> : null}
              </View>
            </View>
          </View>
          <Text variant="body">{body}</Text>
        </Card>
        <Card padded={false}>
          {rows.map((r, i) => (
            <KeyValueRow key={r.label} icon={r.icon} label={r.label} value={r.value} hasDivider={i > 0} />
          ))}
        </Card>
        {note ? <Banner tone="info" description={note} /> : null}
      </SheetScrollView>
    </Sheet>
  );
}
