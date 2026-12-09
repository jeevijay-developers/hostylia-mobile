/**
 * The complaint conversation for staff (web ComplaintCommentThread): every
 * message with its author and verified role (an anonymous student stays
 * "Anonymous student": the view nulls the name), plus the staff reply
 * composer ("complaint comments staff" policy). Polled every 30 s while the
 * detail is on screen, because `complaint_comments` is not in the realtime
 * publication. Sending is never optimistic: the list re-reads after the
 * insert, with the success haptic.
 */
import { CircleAlert, MessageSquare, Send } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { KeyboardAwareField } from "@/components/ui/KeyboardAwareScroll";
import { Banner, Button, Card, cx, haptics, Skeleton, Text, TextInputField, useNotify } from "@/design";
import type { ComplaintComment } from "@/features/complaints/model";
import type { Formatters } from "@/lib/format";
import { COMPLAINT_COMMENT_MAX, complaintCommentSchema } from "@/schemas/complaint";
import { useCSSColor } from "@/theme/use-theme-colors";

import { staffComplaintErrorKey, type StaffComplaint } from "../model";
import { useAddStaffComplaintComment } from "../mutations";

const ROLE_KEYS: Readonly<Record<string, string>> = {
  STUDENT: "staffComplaints.chat.roles.STUDENT",
  PARENT: "staffComplaints.chat.roles.PARENT",
  WARDEN: "staffComplaints.chat.roles.WARDEN",
  ADMIN: "staffComplaints.chat.roles.ADMIN",
  HOSTEL_ADMIN: "staffComplaints.chat.roles.ADMIN",
  SUPER_ADMIN: "staffComplaints.chat.roles.SUPER_ADMIN",
  ACCOUNTANT: "staffComplaints.chat.roles.ACCOUNTANT",
};

function Bubble({ comment, isMine, fmt }: { comment: ComplaintComment; isMine: boolean; fmt: Formatters }) {
  const { t } = useTranslation();
  const roleKey = comment.author_role ? ROLE_KEYS[comment.author_role] : undefined;
  const name = isMine
    ? t("staffComplaints.chat.you")
    : comment.is_anonymous_author
      ? t("staffComplaints.anonymous")
      : comment.author_full_name?.trim() || t("staffComplaints.chat.someone");
  const author = roleKey && !isMine ? `${name} · ${t(roleKey)}` : name;
  const when = fmt.dateTime(comment.created_at);
  return (
    <View className={cx("max-w-[85%] gap-1", isMine ? "items-end self-end" : "items-start self-start")}>
      <Text variant="caption1" color="muted" className="px-1">
        {author}
      </Text>
      <View
        className={cx(
          "rounded-2xl border px-3.5 py-2.5",
          isMine ? "rounded-br-md border-tone-brand-border bg-tone-brand-bg" : "rounded-bl-md border-border bg-surface-secondary",
        )}
        accessible
        accessibilityLabel={`${author}, ${when}: ${comment.body}`}
      >
        <Text variant="body" selectable>
          {comment.body}
        </Text>
      </View>
      <Text variant="caption2" color="muted" className="px-1" style={{ fontVariant: ["tabular-nums"] }}>
        {when}
      </Text>
    </View>
  );
}

export function ComplaintThread({
  complaint,
  comments,
  isLoading,
  isError,
  onRetry,
  userId,
  fmt,
}: {
  complaint: Pick<StaffComplaint, "id" | "tenant_id" | "property_id">;
  comments: readonly ComplaintComment[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  userId: string | null;
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const brand = useCSSColor("primary");
  const send = useAddStaffComplaintComment(complaint);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  const onSend = () => {
    if (send.isPending) return;
    const parsed = complaintCommentSchema.safeParse({ body });
    if (!parsed.success) {
      haptics.warning();
      setError(t(parsed.error.issues[0]?.message ?? "complaints.chat.errors.empty"));
      return;
    }
    setError(null);
    send.mutate(
      { body: parsed.data.body },
      {
        onSuccess: () => {
          haptics.success();
          setBody("");
          notify.success(t("staffComplaints.chat.sent"));
        },
        onError: (e) => {
          haptics.error();
          setError(t(staffComplaintErrorKey(e, "staffComplaints.chat.sendFailed")));
        },
      },
    );
  };

  return (
    <Card className="gap-4 p-5">
      <View className="flex-row items-center gap-2">
        <MessageSquare size={18} color={brand} strokeWidth={2} />
        <Text variant="headline" className="flex-1" accessibilityRole="header">
          {t("staffComplaints.chat.title")}
        </Text>
        {comments.length > 0 ? (
          <Text variant="footnote" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
            {fmt.count(comments.length)}
          </Text>
        ) : null}
      </View>

      {isLoading ? (
        <View className="gap-3" accessibilityLabel={t("common.loading")}>
          <Skeleton className="h-14 w-3/4 rounded-2xl" />
          <Skeleton className="h-14 w-2/3 self-end rounded-2xl" />
        </View>
      ) : isError ? (
        <Banner
          tone="danger"
          icon={CircleAlert}
          description={t("staffComplaints.errors.loadComments")}
          action={{ label: t("common.retry"), onPress: onRetry }}
        />
      ) : comments.length === 0 ? (
        <Text variant="subhead" color="muted">
          {t("staffComplaints.chat.empty")}
        </Text>
      ) : (
        <View className="gap-3" accessibilityRole="list">
          {comments.map((c) => (
            <Bubble key={c.id} comment={c} isMine={userId !== null && c.author_user_id === userId} fmt={fmt} />
          ))}
        </View>
      )}

      <View className="gap-2">
        <KeyboardAwareField>
          {({ onFocus }) => (
            <TextInputField
              label={t("staffComplaints.chat.composerLabel")}
              placeholder={t("staffComplaints.chat.placeholder")}
              value={body}
              onChangeText={(v) => {
                setBody(v);
                if (error) setError(null);
              }}
              onFocus={onFocus}
              errorMessage={error}
              maxLength={COMPLAINT_COMMENT_MAX}
              minLines={2}
              multiline
            />
          )}
        </KeyboardAwareField>
        <View className="flex-row items-center justify-between gap-3">
          <Text variant="caption1" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
            {`${body.length}/${COMPLAINT_COMMENT_MAX}`}
          </Text>
          <Button
            label={t("staffComplaints.chat.send")}
            icon={Send}
            size="md"
            isLoading={send.isPending}
            isDisabled={body.trim().length === 0}
            onPress={onSend}
          />
        </View>
      </View>
    </Card>
  );
}
