/**
 * Restore an archived notice (web RestoreNoticeDialog). A notice that went
 * out becomes active again (nothing is re-sent), with an optional new expiry;
 * one that never went out needs a future "send at" time. Times are on the
 * property clock. Mounted fresh per notice (`key`).
 */
import { RotateCcw } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Banner, Button, haptics, Sheet, Text, useNotify } from "@/design";
import { useNow } from "@/hooks/use-now";
import type { CapabilityStatus } from "@/lib/backend-capabilities";
import { useFormatters } from "@/lib/format";

import { noticeErrorKey, validateRestoreTimes, wasPublished, type StaffNotice } from "../model";
import { useRestoreNotice } from "../mutations";
import { NoticeTimeField } from "./NoticeTimeField";

const HOUR = 60 * 60_000;

export function RestoreNoticeSheet({
  notice,
  tz,
  b7,
  onClose,
}: {
  notice: StaffNotice;
  tz: string;
  b7: CapabilityStatus;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const fmt = useFormatters(tz);
  const now = useNow(30_000);
  const restore = useRestoreNotice(b7);
  const sent = wasPublished(notice);
  const futurePublish = notice.publish_at && Date.parse(notice.publish_at) > Date.now() ? Date.parse(notice.publish_at) : null;
  const [publishAt, setPublishAt] = useState<number | null>(futurePublish);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const check = validateRestoreTimes({ wasPublished: sent, publishAt, expiresAt, now });
  const isBusy = restore.isPending;

  const submit = () => {
    if (isBusy || check.error || check.needsPublishTime) return;
    setFormError(null);
    restore.mutate(
      { notice, publishAtMs: sent ? null : publishAt, expiresAtMs: expiresAt },
      {
        onSuccess: (to) => {
          notify.success(
            to === "PUBLISHED"
              ? t("staffNotices.restore.donePublished")
              : t("staffNotices.restore.doneScheduled", { at: publishAt !== null ? fmt.dateTime(new Date(publishAt)) : "" }),
          );
          onClose();
        },
        onError: (e) => {
          haptics.error();
          setFormError(t(noticeErrorKey(e, "staffNotices.errors.restoreFailed")));
        },
      },
    );
  };

  return (
    <Sheet
      isOpen
      onOpenChange={(open) => {
        if (!open && !isBusy) onClose();
      }}
      title={t("staffNotices.restore.title")}
      description={sent ? t("staffNotices.restore.bodySent") : t("staffNotices.restore.bodyNotSent")}
      hasCloseButton={!isBusy}
    >
      <View className="gap-4 pb-2">
        <Text variant="subhead" className="font-semibold" numberOfLines={2}>
          {notice.title}
        </Text>
        {!sent ? (
          <NoticeTimeField
            label={t("staffNotices.restore.sendAt")}
            valueMs={publishAt}
            onChange={setPublishAt}
            tz={tz}
            emptyText={t("staffNotices.form.notPicked")}
            seedMs={() => Date.now() + HOUR}
            minimumMs={now}
            description={check.needsPublishTime ? t("staffNotices.restore.pickSendAt") : undefined}
            isDisabled={isBusy}
          />
        ) : null}
        <NoticeTimeField
          label={t("staffNotices.restore.newExpiry")}
          valueMs={expiresAt}
          onChange={setExpiresAt}
          tz={tz}
          emptyText={t("staffNotices.form.noExpiry")}
          seedMs={() => (publishAt ?? Date.now()) + 7 * 24 * HOUR}
          minimumMs={publishAt ?? now}
          isClearable
          errorMessage={check.error ? t(check.error) : null}
          isDisabled={isBusy}
        />
        {formError ? <Banner tone="danger" description={formError} /> : null}
        <Button
          label={t("staffNotices.restore.confirm")}
          icon={RotateCcw}
          size="lg"
          isFullWidth
          haptic="impact"
          isLoading={isBusy}
          isDisabled={isBusy || !!check.error || check.needsPublishTime}
          onPress={submit}
        />
      </View>
    </Sheet>
  );
}
