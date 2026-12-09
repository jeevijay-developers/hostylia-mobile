/**
 * Student detail sections ported from the web staff student page:
 *
 * - `StudentActivitySection` (web StudentActivityPanel, the "Overview" tab):
 *   the student's last 15 events rebuilt from their own records (audit logs
 *   are not readable by staff): admission, stays (bed assigned, moved in,
 *   notice, moved out) and, when the caller can read them, invoices,
 *   captured payments and complaints (raised / resolved).
 * - `StudentAgreementSection` (web AgreementViewer `readOnly`): the latest
 *   agreement's state and the exact English click-wrap text. Signing is a
 *   student action from their own portal, so staff never get an accept
 *   control.
 * - `StudentDepositSection` (web StudentFeesPanel "Security deposit",
 *   payments_view): balance and the latest 10 ledger entries, read-only
 *   (deposit edits stay on web, V2-PLAN §9).
 */
import {
  ArrowDownLeft,
  ArrowUpRight,
  BedDouble,
  Bell,
  CircleCheck,
  Clock,
  DoorOpen,
  FileSignature,
  FileText,
  History,
  KeyRound,
  MessageSquareWarning,
  PiggyBank,
  ShieldCheck,
  UserPlus,
  Wallet,
  type LucideIcon,
} from "lucide-react-native";
import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import {
  Button,
  Card,
  EmptyState,
  IconWell,
  ListRow,
  ListSeparator,
  SectionHeader,
  Sheet,
  SkeletonListRow,
  Text,
  TonePill,
} from "@/design";
import { AGREEMENT_TEXT } from "@/features/student/agreement";
import { useFormatters } from "@/lib/format";
import type { StatusTone } from "@/theme/status";

import { stayLocation } from "../model";
import type {
  DepositEntry,
  StudentAgreement,
  StudentAllocation,
  StudentComplaint,
  StudentDetail,
  StudentInvoice,
  StudentPayment,
} from "../queries";

const MAX_EVENTS = 15;
const DEPOSIT_SHOWN = 10;

function humanise(value: string): string {
  const spaced = value.replace(/_/g, " ").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function Skeletons({ rows }: { rows: number }) {
  const { t } = useTranslation();
  return (
    <Card padded={false}>
      <View accessible accessibilityLabel={t("common.loading")}>
        {Array.from({ length: rows }, (_, i) => (
          <Fragment key={i}>
            {i > 0 ? <ListSeparator isInset /> : null}
            <SkeletonListRow />
          </Fragment>
        ))}
      </View>
    </Card>
  );
}

function SectionErrorCard({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <Card padded={false}>
      <EmptyState
        icon={History}
        tone="danger"
        title={message}
        action={{ label: t("common.retry"), onPress: onRetry }}
        isCompact
      />
    </Card>
  );
}

// ─── Activity ───────────────────────────────────────────────────────────────

interface TimelineEvent {
  key: string;
  at: string;
  /** Calendar-day events (invoice issue date) show only the date. */
  isDateOnly: boolean;
  icon: LucideIcon;
  tone: StatusTone;
  title: string;
  detail: string | null;
}

export function StudentActivitySection({
  student,
  allocations,
  invoices,
  payments,
  complaints,
  isLoading,
  tz,
}: {
  student: StudentDetail;
  allocations: readonly StudentAllocation[];
  invoices: readonly StudentInvoice[];
  payments: readonly StudentPayment[];
  complaints: readonly StudentComplaint[];
  isLoading: boolean;
  /** Property timezone for instants. */
  tz: string;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters(tz);
  // Calendar dates ("YYYY-MM-DD") are formatted on UTC so they never shift a day.
  const cal = useFormatters("UTC");

  if (isLoading) return <Skeletons rows={4} />;

  const events: TimelineEvent[] = [
    {
      key: "admitted",
      at: student.created_at,
      isDateOnly: false,
      icon: UserPlus,
      tone: "info",
      title: t("staffStudents.activity.admitted"),
      detail: t("staffStudents.activity.admittedDetail", { id: student.admission_number }),
    },
  ];
  for (const a of allocations) {
    const place = stayLocation(t, a.bed);
    events.push({ key: `alloc-${a.id}`, at: a.created_at, isDateOnly: false, icon: BedDouble, tone: "info", title: t("staffStudents.activity.bedAssigned"), detail: place });
    if (a.activated_at) {
      events.push({ key: `in-${a.id}`, at: a.activated_at, isDateOnly: false, icon: KeyRound, tone: "success", title: t("staffStudents.activity.movedIn"), detail: place });
    }
    if (a.notice_given_at) {
      events.push({
        key: `notice-${a.id}`,
        at: a.notice_given_at,
        isDateOnly: false,
        icon: Bell,
        tone: "warning",
        title: t("staffStudents.activity.notice"),
        detail: a.requested_move_out_date
          ? t("staffStudents.activity.noticeDetail", { date: cal.date(a.requested_move_out_date) })
          : null,
      });
    }
    if (a.closed_at) {
      events.push({ key: `out-${a.id}`, at: a.closed_at, isDateOnly: false, icon: DoorOpen, tone: "neutral", title: t("staffStudents.activity.movedOut"), detail: place });
    }
  }
  for (const i of invoices) {
    if (i.status === "VOID") continue;
    events.push({
      key: `inv-${i.id}`,
      at: i.issue_date,
      isDateOnly: true,
      icon: FileText,
      tone: "brand",
      title: t("staffStudents.activity.invoice", { number: i.invoice_number }),
      detail: t("staffStudents.activity.invoiceDetail", { amount: fmt.money(i.total_paise), date: cal.date(i.due_date) }),
    });
  }
  for (const p of payments) {
    if (p.status !== "CAPTURED") continue;
    events.push({
      key: `pay-${p.id}`,
      at: p.paid_at ?? p.created_at,
      isDateOnly: false,
      icon: Wallet,
      tone: "success",
      title: t("staffStudents.activity.payment"),
      detail: `${fmt.money(p.amount_paise)} · ${p.payment_number}`,
    });
  }
  for (const c of complaints) {
    events.push({ key: `cmp-${c.id}`, at: c.createdAt, isDateOnly: false, icon: MessageSquareWarning, tone: "warning", title: t("staffStudents.activity.complaint"), detail: c.title });
    if (c.resolvedAt) {
      events.push({ key: `cmp-res-${c.id}`, at: c.resolvedAt, isDateOnly: false, icon: CircleCheck, tone: "success", title: t("staffStudents.activity.complaintResolved"), detail: c.title });
    }
  }
  // A date-only value sorts at noon UTC so it never jumps a day.
  const time = (e: TimelineEvent) => new Date(e.isDateOnly ? `${e.at}T12:00:00Z` : e.at).getTime();
  const shown = events
    .filter((e) => !Number.isNaN(time(e)))
    .sort((a, b) => time(b) - time(a))
    .slice(0, MAX_EVENTS);

  if (shown.length === 0) {
    return (
      <Card padded={false}>
        <EmptyState icon={History} title={t("staffStudents.activity.empty")} isCompact />
      </Card>
    );
  }
  return (
    <View className="gap-2">
      <SectionHeader title={t("staffStudents.activity.title")} subtitle={t("staffStudents.activity.subtitle")} />
      <Card padded={false}>
        {shown.map((e, idx) => (
          <Fragment key={e.key}>
            {idx > 0 ? <ListSeparator isInset /> : null}
            <ListRow
              title={e.title}
              subtitle={[e.isDateOnly ? cal.date(e.at) : fmt.dateTime(e.at), e.detail].filter(Boolean).join(" · ")}
              leading={<IconWell icon={e.icon} tone={e.tone} size={36} shape="circle" />}
              hasChevron={false}
            />
          </Fragment>
        ))}
      </Card>
    </View>
  );
}

// ─── Agreement ──────────────────────────────────────────────────────────────

export function StudentAgreementSection({
  agreement,
  isLoading,
  isError,
  onRetry,
  tz,
}: {
  agreement: StudentAgreement | null | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  tz: string;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters(tz);
  const [isOpen, setOpen] = useState(false);

  if (isLoading) return <Skeletons rows={1} />;
  if (isError) return <SectionErrorCard message={t("staffStudents.agreement.loadError")} onRetry={onRetry} />;
  if (!agreement) {
    return (
      <Card padded={false}>
        <EmptyState
          icon={FileSignature}
          title={t("staffStudents.agreement.none")}
          description={t("staffStudents.agreement.noneBody")}
          isCompact
        />
      </Card>
    );
  }
  const isSigned = agreement.status === "SIGNED";
  const label = isSigned
    ? agreement.signed_at
      ? t("staffStudents.agreement.signedOn", { date: fmt.date(agreement.signed_at) })
      : t("staffStudents.agreement.signed")
    : t("staffStudents.agreement.pending");
  const tone: StatusTone = isSigned ? "success" : "warning";
  return (
    <View className="gap-2">
      <SectionHeader title={t("staffStudents.agreement.title")} subtitle={t("staffStudents.agreement.readOnly")} />
      <Card className="gap-3">
        <View className="flex-row items-center gap-3">
          <IconWell icon={isSigned ? ShieldCheck : Clock} tone={tone} size={40} shape="circle" />
          <View className="min-w-0 flex-1 gap-0.5">
            <Text variant="body" className="font-semibold">
              {t("staffStudents.agreement.boarding")}
            </Text>
            <Text variant="footnote" color="muted">
              {t("agreement.template", { version: agreement.template_version })}
            </Text>
          </View>
        </View>
        <View className="flex-row">
          <TonePill tone={tone} icon={isSigned ? ShieldCheck : Clock} label={label} size="sm" />
        </View>
        <Button
          label={t("staffStudents.agreement.view")}
          icon={FileText}
          variant="secondary"
          isFullWidth
          onPress={() => setOpen(true)}
        />
      </Card>
      <Sheet
        isOpen={isOpen}
        onOpenChange={setOpen}
        title={t("staffStudents.agreement.boarding")}
        description={[
          t("agreement.template", { version: agreement.template_version }),
          isSigned && agreement.signed_at
            ? t("staffStudents.agreement.signedVia", { date: fmt.dateTime(agreement.signed_at) })
            : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      >
        <ScrollView style={{ maxHeight: 360 }} contentContainerClassName="gap-3 pb-2">
          <Text variant="footnote" color="muted">
            {t("staffStudents.agreement.englishNote")}
          </Text>
          <View className="rounded-xl bg-surface-secondary p-3" style={{ borderCurve: "continuous" }}>
            <Text variant="footnote" selectable>
              {AGREEMENT_TEXT}
            </Text>
          </View>
        </ScrollView>
      </Sheet>
    </View>
  );
}

// ─── Security deposit ───────────────────────────────────────────────────────

export function StudentDepositSection({
  data,
  isLoading,
  isError,
  onRetry,
  tz,
}: {
  data: { rows: DepositEntry[]; balancePaise: number } | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  tz: string;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters(tz);
  return (
    <View className="gap-2">
      <SectionHeader
        title={t("staffStudents.deposit.title")}
        subtitle={data ? t("staffStudents.deposit.balance", { amount: fmt.money(data.balancePaise) }) : t("staffStudents.fees.readOnly")}
      />
      {isLoading ? (
        <Skeletons rows={2} />
      ) : isError || !data ? (
        <SectionErrorCard message={t("staffStudents.deposit.loadError")} onRetry={onRetry} />
      ) : data.rows.length === 0 ? (
        <Card padded={false}>
          <EmptyState icon={PiggyBank} title={t("staffStudents.deposit.empty")} isCompact />
        </Card>
      ) : (
        <Card padded={false}>
          {data.rows.slice(0, DEPOSIT_SHOWN).map((e, i) => {
            const isCredit = e.direction === "CREDIT";
            const amount = `${isCredit ? "+" : "−"}${fmt.money(e.amount_paise)}`;
            const dirLabel = isCredit ? t("staffStudents.deposit.credit") : t("staffStudents.deposit.debit");
            return (
              <Fragment key={e.id}>
                {i > 0 ? <ListSeparator isInset /> : null}
                <ListRow
                  title={t(`staffStudents.deposit.type.${e.entry_type}`, { defaultValue: humanise(e.entry_type) })}
                  subtitle={[fmt.date(e.created_at), e.description].filter(Boolean).join(" · ")}
                  leading={<IconWell icon={PiggyBank} tone={isCredit ? "success" : "danger"} size={36} shape="circle" />}
                  trailing={<TonePill tone={isCredit ? "success" : "danger"} icon={isCredit ? ArrowDownLeft : ArrowUpRight} label={amount} size="sm" />}
                  trailingAccessibilityLabel={`${dirLabel} ${amount}`}
                  hasChevron={false}
                />
              </Fragment>
            );
          })}
        </Card>
      )}
      {data && data.rows.length > DEPOSIT_SHOWN ? (
        <Text variant="footnote" color="muted" className="px-1">
          {t("staffStudents.deposit.showing", { shown: DEPOSIT_SHOWN, count: data.rows.length })}
        </Text>
      ) : null}
    </View>
  );
}
