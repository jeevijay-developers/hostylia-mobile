/**
 * Notice composer (web NoticeFormDialog, as a pushed screen): a new notice,
 * or edit `?id=`.
 *
 * - Title, message, category, priority.
 * - Audience: Everyone / Residents / Parents / Wardens / Accountants /
 *   Selected residents (picker sheet: residents, and blocks with B7; the
 *   recipient count is resolved as publishing will). Editing a custom notice
 *   keeps its stored list unless "Choose again" (B7 only).
 * - Channels: In-app always on; WhatsApp / Email / SMS as the provider check
 *   allows (B7 channel_availability). Without B7: In-app only, said so.
 * - When: publish now or schedule (native date + time on the property
 *   clock); optional expiry. Web's time rules (future, after it goes out).
 * - A sent notice keeps audience / channels / time read-only with the
 *   reason; an archived one also its expiry (Restore lives on the detail).
 * - Preview sheet → confirm (haptics). Publish carries one idempotency key
 *   per compose intent (a retry of the same content never sends twice).
 *   B7 publish-notice once deployed, else the contract §5.2 fallback
 *   (mutations.ts): queued SCHEDULED for the 5-minute scheduler.
 */
import { randomUUID } from "expo-crypto";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Bell,
  CalendarClock,
  Check,
  CircleAlert,
  Eye,
  Hourglass,
  Info,
  Lock,
  Save,
  Send,
  Users,
  UserRoundPlus,
} from "lucide-react-native";
import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import {
  Banner,
  Button,
  Card,
  ChoiceChip,
  EmptyState,
  haptics,
  Screen,
  SegmentedControl,
  SkeletonCard,
  Text,
  ScreenView,
  useNotify,
  useScreenBottomPadding,
} from "@/design";
import { KeyboardAwareScroll, KeyboardAwareTextField } from "@/components/ui/KeyboardAwareScroll";
import { useWorkspace } from "@/features/auth/use-workspace";
import { useNow } from "@/hooks/use-now";
import { useBackendCapability, type CapabilityStatus } from "@/lib/backend-capabilities";
import type { NoticeAudienceBlock, NoticeAudienceStudent } from "@/lib/db.pending";
import { useFormatters, type Formatters } from "@/lib/format";
import {
  NOTICE_BODY_MAX,
  NOTICE_BODY_MIN,
  NOTICE_CATEGORIES,
  NOTICE_CHANNELS,
  NOTICE_PRIORITIES,
  NOTICE_TITLE_MAX,
  NOTICE_TITLE_MIN,
  withInApp,
  type NoticeAudience,
  type NoticeCategory,
  type NoticeChannel,
  type NoticePriority,
} from "@/schemas/notice";
import { useCSSColor } from "@/theme/use-theme-colors";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import { useStaffToday } from "../shared/today";
import type { StaffModuleProps } from "../staff-scope";
import { CustomAudienceSheet } from "./components/CustomAudienceSheet";
import { audienceText, NoticePriorityPill } from "./components/NoticeBits";
import { NoticePreviewSheet, type NoticePreviewRow } from "./components/NoticePreviewSheet";
import { NoticeTimeField } from "./components/NoticeTimeField";
import {
  canRestoreNotice,
  CATEGORY_VISUAL,
  CHANNEL_ICON,
  isNoticeAudience,
  noticeErrorKey,
  noticePhase,
  noticeRowAccess,
  PRIORITY_VISUAL,
  staffNoticesPermissions,
  validateComposerTimes,
  type StaffNotice,
  type StaffNoticesPermissions,
} from "./model";
import { useEditNotice, usePublishNotice, type EditNoticeInput } from "./mutations";
import {
  readErrorKey,
  useNoticeAudiencePreview,
  useNoticeChannelAvailability,
  useNoticeDefaultChannels,
  useStaffNotice,
} from "./queries";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOUR = 60 * 60_000;

const ms = (v: string | null | undefined): number | null => {
  if (!v) return null;
  const n = Date.parse(v);
  return Number.isNaN(n) ? null : n;
};

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string | null }) {
  return (
    <View className="gap-2">
      <Text variant="subhead" className="font-semibold" accessibilityRole="header">
        {label}
      </Text>
      {children}
      {hint ? (
        <Text variant="footnote" color="muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

function ReadOnlyValue({ children }: { children: string }) {
  const muted = useCSSColor("mutedForeground");
  return (
    <View
      className="flex-row items-center gap-2 rounded-xl border border-border bg-surface-secondary px-3 py-2.5"
      style={{ borderCurve: "continuous", minHeight: 44 }}
    >
      <Lock size={14} color={muted} />
      <Text variant="subhead" className="flex-1">
        {children}
      </Text>
    </View>
  );
}

export function NoticeComposeScreen(props: StaffModuleProps) {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ id?: string }>();
  const rawId = typeof params.id === "string" && params.id.length > 0 ? params.id : null;
  const noticeId = rawId && UUID_RE.test(rawId) ? rawId : null;
  const { userId } = useWorkspace();
  const scope = { tenantId: props.tenantId, propertyId: props.propertyId };
  const noticeQ = useStaffNotice(scope, noticeId);
  const perms = staffNoticesPermissions(props.role, props.permissions.can, props.blockId);
  const b7 = useBackendCapability("B7").status;

  if (!props.propertyId || !props.tenantId) return <StaffNoProperty />;

  if (rawId) {
    let state: ReactNode = null;
    if (!noticeId) {
      state = <EmptyState icon={CircleAlert} title={t("staffNotices.detail.notFound")} />;
    } else if (noticeQ.isLoading) {
      state = (
        <View className="gap-4" accessible accessibilityLabel={t("common.loading")}>
          <SkeletonCard />
          <SkeletonCard />
        </View>
      );
    } else if (noticeQ.isError && !noticeQ.data) {
      state = (
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t(readErrorKey(noticeQ.error, "staffNotices.errors.loadOne"))}
          action={{ label: t("common.retry"), onPress: () => void noticeQ.refetch() }}
        />
      );
    } else if (!noticeQ.data) {
      state = <EmptyState icon={CircleAlert} title={t("staffNotices.detail.notFound")} description={t("staffNotices.detail.notFoundBody")} />;
    } else if (!noticeRowAccess(perms, noticeQ.data, userId).canEdit) {
      state = <EmptyState icon={Lock} title={t("staffNotices.compose.cantEdit")} description={t("staffNotices.detail.notYours")} />;
    }
    if (state || !noticeQ.data) return <Screen bottomInset="safe">{state}</Screen>;
    return (
      <NoticeComposer
        key={noticeQ.data.id}
        tenantId={props.tenantId}
        propertyId={props.propertyId}
        perms={perms}
        b7={b7}
        notice={noticeQ.data}
      />
    );
  }

  if (!perms.canCreate) {
    return (
      <Screen bottomInset="safe">
        <EmptyState icon={Lock} title={t("staffNotices.compose.cantCreate")} description={t("staffNotices.readOnlyBlock")} />
      </Screen>
    );
  }
  return <NoticeComposer tenantId={props.tenantId} propertyId={props.propertyId} perms={perms} b7={b7} notice={null} />;
}

function NoticeComposer({
  tenantId,
  propertyId,
  perms,
  b7,
  notice,
}: {
  tenantId: string;
  propertyId: string;
  perms: StaffNoticesPermissions;
  b7: CapabilityStatus;
  notice: StaffNotice | null;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const notify = useNotify();
  const day = useStaffToday(propertyId);
  const fmt = useFormatters(day.tz);
  const now = useNow(30_000);
  const formBottomPadding = useScreenBottomPadding("safe");
  const scope = { tenantId, propertyId };
  const isEdit = notice !== null;
  // The phase the editor opened in decides which fields may change (web: re-evaluated on the tick).
  const phase = notice ? noticePhase(notice, now) : "SCHEDULED";
  const canEditDelivery = !notice || phase === "SCHEDULED";
  const canEditExpiry = !notice || phase !== "ARCHIVED";
  const isFallback = b7 === "unavailable";

  const [title, setTitle] = useState(notice?.title ?? "");
  const [body, setBody] = useState(notice?.body ?? "");
  const [category, setCategory] = useState<NoticeCategory>(notice?.category ?? "GENERAL");
  const [priority, setPriority] = useState<NoticePriority>(notice?.priority ?? "NORMAL");
  const [audience, setAudience] = useState<NoticeAudience>(() => {
    const stored = notice?.audience_type;
    return isNoticeAudience(stored) && perms.audiences.includes(stored) ? stored : "ALL";
  });
  const [chooseRecipients, setChooseRecipients] = useState(notice?.audience_type !== "CUSTOM");
  const [customStudents, setCustomStudents] = useState<NoticeAudienceStudent[]>([]);
  const [customBlocks, setCustomBlocks] = useState<NoticeAudienceBlock[]>([]);
  const [isPickerOpen, setPickerOpen] = useState(false);
  const [pickedChannels, setPickedChannels] = useState<NoticeChannel[] | null>(notice ? withInApp(notice.channels) : null);
  const initialPublishAt = notice && phase === "SCHEDULED" ? ms(notice.publish_at) : null;
  const initialExpiresAt = notice ? ms(notice.expires_at) : null;
  const [when, setWhen] = useState<"NOW" | "SCHEDULE">(isEdit ? "SCHEDULE" : "NOW");
  const [publishAt, setPublishAt] = useState<number | null>(initialPublishAt);
  const [expiresAt, setExpiresAt] = useState<number | null>(initialExpiresAt);
  const [isPreviewOpen, setPreviewOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const intent = useRef<{ fingerprint: string; key: string } | null>(null);

  const defaultsQ = useNoticeDefaultChannels(scope);
  const channelsQ = useNoticeChannelAvailability(scope, b7, canEditDelivery);
  const publish = usePublishNotice(scope, b7);
  const edit = useEditNotice(b7);
  const isBusy = publish.isPending || edit.isPending;

  // ── Channels (web: stored channels stay removable even when unavailable; unavailable never added) ──
  const availability = channelsQ.data?.map;
  const isAvailable = (c: NoticeChannel) => c === "IN_APP" || availability?.[c].available === true;
  const storedChannels = notice ? withInApp(notice.channels) : [];
  const channels = withInApp(pickedChannels ?? defaultsQ.data ?? []);
  const isPicked = (c: NoticeChannel) => channels.includes(c) && (isAvailable(c) || storedChannels.includes(c));
  const activeChannels = channels.filter(isPicked);
  const channelsChanged =
    activeChannels.length !== storedChannels.length || activeChannels.some((c) => !storedChannels.includes(c));

  // ── Audience ──
  const canRechoose = !isFallback;
  const needsSelection = canEditDelivery && audience === "CUSTOM" && chooseRecipients;
  const studentIds = customStudents.map((s) => s.id);
  const blockIds = customBlocks.map((b) => b.id);
  const previewQ = useNoticeAudiencePreview(scope, b7, studentIds, blockIds, needsSelection);
  const selectionReady = !needsSelection || (previewQ.isSuccess && previewQ.data.count > 0);
  const audienceOptions = perms.audiences.filter(
    (a) => a !== "CUSTOM" || !isFallback || !isEdit || notice?.audience_type === "CUSTOM",
  );

  // ── Times ──
  const times = validateComposerTimes({
    canEditDelivery,
    canEditExpiry,
    when,
    publishAt,
    initialPublishAt,
    expiresAt,
    initialExpiresAt,
    sentAt: notice ? (ms(notice.published_at) ?? ms(notice.publish_at)) : null,
    now,
  });
  const scheduleError = times.error === "staffNotices.form.errors.scheduleFuture" ? times.error : null;
  const expiryError = times.error && !scheduleError ? times.error : null;
  const publishChanged = when === "NOW" || publishAt !== initialPublishAt;
  const expiryChanged = expiresAt !== initialExpiresAt;

  const titleLen = title.trim().length;
  const bodyLen = body.trim().length;
  const isContentOk =
    titleLen >= NOTICE_TITLE_MIN && titleLen <= NOTICE_TITLE_MAX && bodyLen >= NOTICE_BODY_MIN && bodyLen <= NOTICE_BODY_MAX;
  const canSubmit =
    (!canEditDelivery || channelsQ.isSuccess) &&
    b7 !== "loading" &&
    isContentOk &&
    selectionReady &&
    !times.needsPublishTime &&
    !times.error;

  const goesOutText = (f: Formatters): string => {
    if (!canEditDelivery && notice) {
      const at = notice.published_at ?? notice.publish_at;
      return at ? t("staffNotices.when.publishedAt", { at: f.dateTime(at) }) : t("staffNotices.when.notSent");
    }
    if (when === "NOW") return isFallback ? t("staffNotices.when.withinFive") : t("staffNotices.when.now");
    return publishAt !== null ? t("staffNotices.when.goesOutAt", { at: f.dateTime(new Date(publishAt)) }) : "—";
  };

  const audienceSummary = (): string => {
    if (audience !== "CUSTOM") return t(`staffNotices.audience.${audience}`);
    if (!needsSelection && notice) return audienceText(t, notice);
    if (previewQ.data) return t("staffNotices.audience.customCount", { count: previewQ.data.count });
    return t("staffNotices.audience.CUSTOM");
  };

  const previewRows: NoticePreviewRow[] = [
    { icon: Users, label: t("staffNotices.detail.audience"), value: audienceSummary() },
    {
      icon: Bell,
      label: t("staffNotices.detail.channels"),
      value: (canEditDelivery ? activeChannels : storedChannels).map((c) => t(`staffNotices.channel.${c}`)).join(", "),
    },
    { icon: CalendarClock, label: t("staffNotices.detail.when"), value: goesOutText(fmt) },
    {
      icon: Hourglass,
      label: t("staffNotices.detail.expires"),
      value: expiresAt !== null ? fmt.dateTime(new Date(expiresAt)) : t("staffNotices.form.noExpiry"),
    },
  ];

  const confirmLabel = isEdit
    ? t("staffNotices.compose.save")
    : when === "SCHEDULE"
      ? t("staffNotices.compose.schedule")
      : t("staffNotices.compose.publishNow");

  const previewNote = isEdit
    ? t("staffNotices.compose.editNote")
    : isFallback && when === "NOW"
      ? t("staffNotices.compose.fallbackNote")
      : null;

  const done = () => {
    if (router.canGoBack()) router.back();
  };

  const submit = () => {
    if (isBusy || !canSubmit) return;
    setSubmitError(null);
    const onError = (e: unknown) => {
      haptics.error();
      setSubmitError(t(noticeErrorKey(e, isEdit ? "staffNotices.errors.saveFailed" : "staffNotices.errors.publishFailed")));
    };

    if (!notice) {
      const values = {
        title,
        body,
        priority,
        category,
        audience,
        channels: activeChannels,
        customStudentIds: audience === "CUSTOM" ? studentIds : [],
        customBlockIds: audience === "CUSTOM" ? blockIds : [],
        publishNow: when === "NOW",
        publishAtMs: when === "SCHEDULE" ? publishAt : null,
        expiresAtMs: expiresAt,
      };
      // Same content = same intent = same key (a retry is a replay); any change = a new notice.
      const fingerprint = JSON.stringify(values);
      if (!intent.current || intent.current.fingerprint !== fingerprint) intent.current = { fingerprint, key: randomUUID() };
      publish.mutate(
        { ...values, idempotencyKey: intent.current.key },
        {
          onSuccess: (r) => {
            intent.current = null;
            if (r.status === "PUBLISHED") notify.success(t("staffNotices.compose.published"));
            else if (values.publishNow) notify.success(t("staffNotices.compose.queued"));
            else notify.success(t("staffNotices.compose.scheduled", { at: publishAt !== null ? fmt.dateTime(new Date(publishAt)) : "" }));
            setPreviewOpen(false);
            done();
          },
          onError,
        },
      );
      return;
    }

    const input: EditNoticeInput = { notice, phase, title, body, priority, category };
    if (canEditDelivery) {
      input.audience = audience;
      if (needsSelection) input.customRecipients = { studentIds, blockIds };
      if (channelsChanged) input.channels = activeChannels;
      if (when === "NOW") input.publishNow = true;
      else if (publishChanged && publishAt !== null) input.publishAtMs = publishAt;
    }
    if (canEditExpiry && expiryChanged) input.expiresAtMs = expiresAt;
    edit.mutate(input, {
      onSuccess: (r) => {
        notify.success(r.queuedForNextRun ? t("staffNotices.compose.updatedQueued") : t("staffNotices.compose.updated"));
        setPreviewOpen(false);
        done();
      },
      onError,
    });
  };

  const sentNote =
    notice && phase === "ACTIVE"
      ? t("staffNotices.compose.sentNote", { at: fmt.dateTime(notice.published_at ?? notice.publish_at ?? notice.created_at) })
      : notice && phase === "ARCHIVED"
        ? canRestoreNotice(notice, phase)
          ? t("staffNotices.compose.archivedNote")
          : t("staffNotices.detail.notRestorable")
        : null;

  const unavailableChannels = NOTICE_CHANNELS.filter((c) => c !== "IN_APP" && !isAvailable(c));

  return (
    <>
      <ScreenView>
        <KeyboardAwareScroll
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: formBottomPadding, gap: 20 }}
        >
          <Text variant="subhead" color="muted">
            {isEdit ? t("staffNotices.compose.editIntro") : t("staffNotices.compose.createIntro")}
          </Text>

          {isFallback && canEditDelivery ? (
            <Banner tone="info" icon={Info} description={t("staffNotices.compose.fallbackBanner")} />
          ) : null}

          <KeyboardAwareTextField
            label={t("staffNotices.form.title")}
            placeholder={t("staffNotices.form.titlePlaceholder")}
            value={title}
            onChangeText={setTitle}
            maxLength={NOTICE_TITLE_MAX}
            isRequired
            isDisabled={isBusy}
          />
          <KeyboardAwareTextField
            label={t("staffNotices.form.body")}
            placeholder={t("staffNotices.form.bodyPlaceholder")}
            description={t("staffNotices.form.bodyCount", { count: bodyLen, max: NOTICE_BODY_MAX })}
            value={body}
            onChangeText={setBody}
            maxLength={NOTICE_BODY_MAX}
            minLines={6}
            isRequired
            isDisabled={isBusy}
          />

          <Field label={t("staffNotices.form.category")}>
            <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("staffNotices.form.category")}>
              {NOTICE_CATEGORIES.map((c) => (
                <ChoiceChip
                  key={c}
                  label={t(`staffNotices.category.${c}`)}
                  icon={CATEGORY_VISUAL[c].icon}
                  isSelected={category === c}
                  isDisabled={isBusy}
                  onPress={() => setCategory(c)}
                />
              ))}
            </View>
          </Field>

          <Field label={t("staffNotices.form.priority")}>
            <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("staffNotices.form.priority")}>
              {NOTICE_PRIORITIES.map((p) => (
                <ChoiceChip
                  key={p}
                  label={t(`staffNotices.priority.${p}`)}
                  icon={PRIORITY_VISUAL[p].icon}
                  isSelected={priority === p}
                  isDisabled={isBusy}
                  onPress={() => setPriority(p)}
                />
              ))}
            </View>
          </Field>

          {sentNote ? <Banner tone="neutral" icon={Lock} description={sentNote} /> : null}

          <Field
            label={t("staffNotices.form.audience")}
            hint={canEditDelivery ? t(`staffNotices.audienceHint.${audience}`) : null}
          >
            {canEditDelivery ? (
              <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("staffNotices.form.audience")}>
                {audienceOptions.map((a) => (
                  <ChoiceChip
                    key={a}
                    label={t(`staffNotices.audience.${a}`)}
                    icon={a === "CUSTOM" ? UserRoundPlus : Users}
                    isSelected={audience === a}
                    isDisabled={isBusy}
                    onPress={() => setAudience(a)}
                  />
                ))}
              </View>
            ) : notice ? (
              <ReadOnlyValue>{audienceText(t, notice)}</ReadOnlyValue>
            ) : null}
          </Field>

          {canEditDelivery && audience === "CUSTOM" ? (
            <Card className="gap-3 p-4">
              {notice?.audience_type === "CUSTOM" ? (
                canRechoose ? (
                  <SegmentedControl
                    options={[
                      {
                        value: "keep",
                        label:
                          notice.recipientCount !== null
                            ? t("staffNotices.compose.keepListCount", { count: notice.recipientCount })
                            : t("staffNotices.compose.keepList"),
                      },
                      { value: "choose", label: t("staffNotices.compose.chooseAgain") },
                    ]}
                    value={chooseRecipients ? "choose" : "keep"}
                    onChange={(v) => setChooseRecipients(v === "choose")}
                    accessibilityLabel={t("staffNotices.compose.recipients")}
                    isDisabled={isBusy}
                  />
                ) : (
                  <Text variant="subhead" color="muted">
                    {t("staffNotices.compose.keepListFallback", { audience: audienceText(t, notice) })}
                  </Text>
                )
              ) : null}
              {needsSelection ? (
                <>
                  <Pressable
                    onPress={() => setPickerOpen(true)}
                    disabled={isBusy}
                    accessibilityRole="button"
                    accessibilityHint={t("staffNotices.compose.pickHint")}
                    className="flex-row items-center gap-3 active:opacity-70"
                    style={{ minHeight: 44 }}
                  >
                    <View className="min-w-0 flex-1">
                      <Text variant="body" className="font-medium">
                        {customStudents.length + customBlocks.length === 0
                          ? t("staffNotices.compose.pickNone")
                          : t("staffNotices.compose.pickSummary", { students: customStudents.length, blocks: customBlocks.length })}
                      </Text>
                      <Text variant="footnote" color="muted" accessibilityLiveRegion="polite">
                        {previewQ.isFetching
                          ? t("staffNotices.compose.counting")
                          : previewQ.isError
                            ? t(readErrorKey(previewQ.error, "staffNotices.errors.loadPreview"))
                            : previewQ.data
                              ? previewQ.data.duplicates > 0
                                ? t("staffNotices.compose.recipientCountDup", {
                                    count: previewQ.data.count,
                                    duplicates: previewQ.data.duplicates,
                                  })
                                : t("staffNotices.compose.recipientCount", { count: previewQ.data.count })
                              : t("staffNotices.compose.pickBody")}
                      </Text>
                    </View>
                    <Button
                      label={t("staffNotices.compose.pick")}
                      icon={UserRoundPlus}
                      variant="outline"
                      size="sm"
                      isDisabled={isBusy}
                      onPress={() => setPickerOpen(true)}
                    />
                  </Pressable>
                  {previewQ.isSuccess && previewQ.data.count === 0 ? (
                    <Banner tone="warning" icon={CircleAlert} description={t("staffNotices.errors.NOTICE_NO_RECIPIENTS")} />
                  ) : null}
                </>
              ) : null}
            </Card>
          ) : null}

          <Field
            label={t("staffNotices.form.channels")}
            hint={canEditDelivery ? (isFallback ? t("staffNotices.compose.channelsFallback") : t("staffNotices.compose.channelsHint")) : null}
          >
            {canEditDelivery ? (
              channelsQ.isError ? (
                <Banner
                  tone="warning"
                  icon={CircleAlert}
                  description={t(readErrorKey(channelsQ.error, "staffNotices.errors.loadChannels"))}
                  action={{ label: t("common.retry"), onPress: () => void channelsQ.refetch() }}
                />
              ) : (
                <View className="flex-row flex-wrap gap-2">
                  {NOTICE_CHANNELS.map((c) => {
                    const alwaysOn = c === "IN_APP";
                    const selected = alwaysOn || isPicked(c);
                    const label = t(`staffNotices.channel.${c}`);
                    return (
                      <ChoiceChip
                        key={c}
                        label={label}
                        icon={alwaysOn ? Lock : selected ? Check : CHANNEL_ICON[c]}
                        isSelected={selected}
                        isDisabled={isBusy || alwaysOn || (!isAvailable(c) && !selected) || channelsQ.isLoading}
                        accessibilityLabel={
                          alwaysOn
                            ? t("staffNotices.compose.alwaysOn", { channel: label })
                            : !isAvailable(c) && !selected
                              ? t("staffNotices.compose.unavailableA11y", { channel: label })
                              : label
                        }
                        onPress={() =>
                          setPickedChannels(selected ? activeChannels.filter((x) => x !== c) : withInApp([...activeChannels, c]))
                        }
                      />
                    );
                  })}
                </View>
              )
            ) : notice ? (
              <ReadOnlyValue>{storedChannels.map((c) => t(`staffNotices.channel.${c}`)).join(", ")}</ReadOnlyValue>
            ) : null}
            {canEditDelivery && !isFallback && availability
              ? unavailableChannels.map((c) => (
                  <Text key={c} variant="footnote" color="muted">
                    {t("staffNotices.compose.unavailableReason", {
                      channel: t(`staffNotices.channel.${c}`),
                      reason: availability[c].reason ?? t("staffNotices.compose.unavailable"),
                    })}
                  </Text>
                ))
              : null}
          </Field>

          <Field label={t("staffNotices.form.when")}>
            {canEditDelivery ? (
              <View className="gap-3">
                <SegmentedControl
                  options={[
                    { value: "NOW", label: isEdit ? t("staffNotices.compose.sendNow") : t("staffNotices.compose.publishNowShort") },
                    { value: "SCHEDULE", label: t("staffNotices.compose.scheduleShort") },
                  ]}
                  value={when}
                  onChange={(v) => {
                    setWhen(v);
                    if (v === "SCHEDULE" && publishAt === null) setPublishAt(Math.ceil((Date.now() + HOUR) / (15 * 60_000)) * 15 * 60_000);
                  }}
                  accessibilityLabel={t("staffNotices.form.when")}
                  isDisabled={isBusy}
                />
                {when === "SCHEDULE" ? (
                  <NoticeTimeField
                    label={t("staffNotices.form.publishAt")}
                    valueMs={publishAt}
                    onChange={setPublishAt}
                    tz={day.tz}
                    emptyText={t("staffNotices.form.notPicked")}
                    seedMs={() => Math.ceil((Date.now() + HOUR) / (15 * 60_000)) * 15 * 60_000}
                    minimumMs={now}
                    description={times.needsPublishTime ? t("staffNotices.form.pickPublishAt") : t("staffNotices.form.propertyClock")}
                    errorMessage={scheduleError ? t(scheduleError) : null}
                    isDisabled={isBusy}
                  />
                ) : isEdit || isFallback ? (
                  <Text variant="footnote" color="muted">
                    {t("staffNotices.when.withinFive")}
                  </Text>
                ) : null}
              </View>
            ) : notice ? (
              <ReadOnlyValue>{goesOutText(fmt)}</ReadOnlyValue>
            ) : null}
          </Field>

          <Field label={t("staffNotices.form.expiry")}>
            {canEditExpiry ? (
              <NoticeTimeField
                label={t("staffNotices.form.expiresAt")}
                valueMs={expiresAt}
                onChange={setExpiresAt}
                tz={day.tz}
                emptyText={t("staffNotices.form.noExpiry")}
                seedMs={() => (when === "SCHEDULE" && publishAt !== null ? publishAt : Date.now()) + 7 * 24 * HOUR}
                minimumMs={when === "SCHEDULE" && publishAt !== null ? publishAt : now}
                isClearable
                description={t("staffNotices.form.expiryHint")}
                errorMessage={expiryError ? t(expiryError) : null}
                isDisabled={isBusy}
              />
            ) : notice ? (
              <ReadOnlyValue>{notice.expires_at ? fmt.dateTime(notice.expires_at) : t("staffNotices.form.noExpiry")}</ReadOnlyValue>
            ) : null}
          </Field>

          {priority !== "NORMAL" ? (
            <View className="flex-row items-center gap-2">
              <NoticePriorityPill priority={priority} size="sm" />
              <Text variant="footnote" color="muted" className="flex-1">
                {t(`staffNotices.priorityHint.${priority}`)}
              </Text>
            </View>
          ) : null}

          {submitError && !isPreviewOpen ? <Banner tone="danger" description={submitError} /> : null}

          <View className="gap-3 pt-1">
            <Button
              label={t("staffNotices.compose.preview")}
              icon={Eye}
              size="lg"
              isFullWidth
              haptic="selection"
              isDisabled={isBusy || !canSubmit}
              onPress={() => {
                setSubmitError(null);
                setPreviewOpen(true);
              }}
              accessibilityHint={t("staffNotices.compose.previewHint")}
            />
            {!canSubmit && !isBusy ? (
              <Text variant="footnote" color="muted" className="text-center">
                {!isContentOk
                  ? t("staffNotices.compose.needContent")
                  : !selectionReady
                    ? t("staffNotices.compose.needRecipients")
                    : times.needsPublishTime
                      ? t("staffNotices.form.pickPublishAt")
                      : times.error
                        ? t(times.error)
                        : t("common.loading")}
              </Text>
            ) : null}
          </View>
        </KeyboardAwareScroll>
      </ScreenView>

      <NoticePreviewSheet
        isOpen={isPreviewOpen}
        onOpenChange={setPreviewOpen}
        title={title.trim()}
        body={body.trim()}
        category={category}
        priority={priority}
        rows={previewRows}
        note={previewNote}
        confirmLabel={confirmLabel}
        confirmIcon={isEdit ? Save : Send}
        isBusy={isBusy}
        errorMessage={submitError}
        onConfirm={submit}
      />
      {needsSelection ? (
        <CustomAudienceSheet
          isOpen={isPickerOpen}
          onOpenChange={setPickerOpen}
          scope={scope}
          b7={b7}
          students={customStudents}
          blocks={customBlocks}
          onApply={(s, b) => {
            setCustomStudents(s);
            setCustomBlocks(b);
          }}
        />
      ) : null}
    </>
  );
}
