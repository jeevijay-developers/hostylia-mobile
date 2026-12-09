/**
 * Emergency contact (`/parent/emergency-contact`, Parent+ extra, V2-PLAN V2;
 * contract B15), a native form sheet opened from Home, Complaints help and
 * Profile & Settings.
 *
 * - 112 first (India's national emergency number) for medical / safety
 *   emergencies.
 * - The hostel office: name, address, number and email, with Call (large),
 *   then SMS, WhatsApp and Email actions (`ContactActions`). SMS / WhatsApp /
 *   email open pre-filled with the child's name, so the office knows who it
 *   is about. Each action only shows when the hostel shared that detail;
 *   WhatsApp only for a full mobile number.
 * - On duty now (B15 `fn_parent_hostel_contacts`): up to five wardens with
 *   shift and block. ROSTER entries with their own number get Call / SMS /
 *   WhatsApp; ROLE entries never carry a personal phone (owner decision), so
 *   their Call uses the office number. Before B15 is deployed the office card
 *   comes from a direct `properties` read (contract §5.2) and no on-duty list
 *   is shown.
 * - "Message the warden" opens the Chat tab.
 *
 * Always allowed for a linked guardian (no link flag), for the selected child.
 * Every number comes from the hostel; nothing is inferred.
 */
import { useRouter } from "expo-router";
import {
  Building2,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquareText,
  MessagesSquare,
  Phone,
  PhoneCall,
  Siren,
  UserRound,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Linking, Platform, View } from "react-native";

import {
  SheetScreen,
  Eyebrow,
  Button,
  Card,
  ContactActions,
  EmptyState,
  IconButton,
  IconWell,
  ListSeparator,
  Reveal,
  Skeleton,
  SkeletonText,
  Text,
  useNotify,
  type ContactAction,
} from "@/design";
import { formatClockTime } from "@/features/gate-pass/model";
import { mailUrl, smsUrl, telUrl, whatsappUrl } from "@/features/parent/contact-links";
import { useHostelContacts } from "@/features/parent/queries";
import { useParentScope } from "@/features/parent/scope";
import type { HostelOfficeAddress, OnDutyWarden } from "@/lib/db.pending";
import { APP_LOCALE } from "@/lib/format";
import { parentTab } from "@/lib/routes";
import { useShellNavigate } from "@/lib/shell-navigation";
import { useCSSColor } from "@/theme/use-theme-colors";

const NATIONAL_EMERGENCY = "112";

function addressLines(a: HostelOfficeAddress): string[] {
  const cityLine = [a.city, a.state].filter(Boolean).join(", ");
  return [a.line1, a.line2, a.landmark, [cityLine, a.postalCode].filter(Boolean).join(" ")].filter(
    (v): v is string => !!v && v.trim().length > 0,
  );
}

/** Opens a contact link; a device without the app (no SIM, no WhatsApp, no mail) gets a toast. */
function useOpenLink() {
  const { t } = useTranslation();
  const notify = useNotify();
  return (url: string | null, failKey: string) => {
    if (!url) return;
    void Linking.openURL(url).catch(() => notify.error(t(failKey)));
  };
}

/** Call / SMS / WhatsApp (+ Email) actions for one number, only those that can work. */
function useContactActions(childName: string) {
  const { t } = useTranslation();
  const open = useOpenLink();
  const message = t("parentContacts.prefill", { name: childName });
  return ({
    phone,
    email,
    who,
    withCall,
  }: {
    phone: string | null;
    email?: string | null;
    who: string;
    withCall: boolean;
  }): ContactAction[] => {
    const actions: ContactAction[] = [];
    const tel = telUrl(phone);
    const sms = smsUrl(phone, message, Platform.OS);
    const wa = whatsappUrl(phone, message);
    const mail = mailUrl(email, t("parentContacts.mailSubject", { name: childName }));
    if (withCall && tel) {
      actions.push({
        key: "call",
        label: t("parentContacts.actions.call"),
        icon: Phone,
        tone: "success",
        accessibilityLabel: t("parentContacts.actions.callA11y", { who }),
        onPress: () => open(tel, "parentContacts.callFailed"),
      });
    }
    if (sms) {
      actions.push({
        key: "sms",
        label: t("parentContacts.actions.sms"),
        icon: MessageSquareText,
        tone: "brand",
        accessibilityLabel: t("parentContacts.actions.smsA11y", { who }),
        accessibilityHint: t("parentContacts.actions.prefillHint", { name: childName }),
        onPress: () => open(sms, "parentContacts.smsFailed"),
      });
    }
    if (wa) {
      actions.push({
        key: "whatsapp",
        label: t("parentContacts.actions.whatsapp"),
        icon: MessagesSquare,
        tone: "success",
        accessibilityLabel: t("parentContacts.actions.whatsappA11y", { who }),
        accessibilityHint: t("parentContacts.actions.prefillHint", { name: childName }),
        onPress: () => open(wa, "parentContacts.whatsappFailed"),
      });
    }
    if (mail) {
      actions.push({
        key: "email",
        label: t("parentContacts.actions.email"),
        icon: Mail,
        tone: "info",
        accessibilityLabel: t("parentContacts.actions.emailA11y", { who }),
        onPress: () => open(mail, "parentContacts.emailFailed"),
      });
    }
    return actions;
  };
}

function WardenRow({
  warden,
  officePhone,
  childName,
}: {
  warden: OnDutyWarden;
  officePhone: string | null;
  childName: string;
}) {
  const { t } = useTranslation();
  const open = useOpenLink();
  const buildActions = useContactActions(childName);
  const locale = APP_LOCALE;
  const start = warden.shiftStart ? formatClockTime(warden.shiftStart, locale) : null;
  const end = warden.shiftEnd ? formatClockTime(warden.shiftEnd, locale) : null;
  const shift = [warden.shiftName, start && end ? t("parentContacts.shiftRange", { start, end }) : null]
    .filter(Boolean)
    .join(" · ");
  const lines = [shift, warden.blockName ? t("parentContacts.block", { block: warden.blockName }) : null].filter(
    (v): v is string => !!v,
  );
  const name = warden.name || t("parentContacts.wardenFallback");
  const callTarget = warden.phone ?? officePhone;
  // Own roster number: SMS + WhatsApp under the row. ROLE entries: office call only.
  const extra = warden.phone ? buildActions({ phone: warden.phone, who: name, withCall: false }) : [];
  return (
    <View className="gap-3 px-4 py-3">
      <View className="min-h-12 flex-row items-center gap-3">
        <IconWell icon={UserRound} tone="brand" size={40} shape="circle" />
        <View className="min-w-0 flex-1 gap-0.5" accessible accessibilityLabel={[name, ...lines].join(", ")}>
          <Text variant="headline" numberOfLines={2}>
            {name}
          </Text>
          {lines.map((line) => (
            <Text key={line} variant="footnote" color="muted">
              {line}
            </Text>
          ))}
          {!warden.phone && officePhone ? (
            <Text variant="caption1" color="muted">
              {t("parentContacts.viaOffice")}
            </Text>
          ) : null}
        </View>
        {callTarget ? (
          <IconButton
            icon={Phone}
            variant="secondary"
            haptic="impact"
            accessibilityLabel={
              warden.phone ? t("parentContacts.callWarden", { name }) : t("parentContacts.callOfficeFor", { name })
            }
            onPress={() => open(telUrl(callTarget), "parentContacts.callFailed")}
          />
        ) : null}
      </View>
      {extra.length > 0 ? (
        <ContactActions actions={extra} accessibilityLabel={t("parentContacts.actions.groupFor", { who: name })} />
      ) : null}
    </View>
  );
}

export default function EmergencyContactSheet() {
  const { t } = useTranslation();
  const router = useRouter();
  const shellNavigate = useShellNavigate();
  const scope = useParentScope();
  const child = scope.child;
  const contacts = useHostelContacts(child);
  const open = useOpenLink();
  const muted = useCSSColor("mutedForeground");
  const childName = child?.student_name ?? "";
  const buildActions = useContactActions(childName);
  const data = contacts.data ?? null;
  const office = data?.office ?? null;
  const officeActions = office
    ? buildActions({ phone: office.phone, email: office.email, who: office.name, withCall: false })
    : [];
  const address = office ? addressLines(office.address) : [];

  return (
    <SheetScreen
      title={t("parentContacts.title")}
      subtitle={child ? t("parentContacts.subtitle", { name: child.student_name, hostel: child.property_name }) : undefined}
      closeLabel={t("common.close")}
      onClose={() => {
        if (router.canGoBack()) router.back();
      }}
    >

      <Reveal index={0}>
        <Card className="gap-3 border-tone-danger-border bg-tone-danger-bg">
          <View className="flex-row items-start gap-3">
            <IconWell icon={Siren} tone="danger" size={40} />
            <View className="min-w-0 flex-1 gap-0.5">
              <Text variant="headline" className="text-tone-danger">
                {t("parentContacts.emergencyTitle")}
              </Text>
              <Text variant="footnote">{t("parentContacts.emergencyBody")}</Text>
            </View>
          </View>
          <Button
            label={t("parentContacts.call112")}
            icon={PhoneCall}
            variant="danger"
            size="md"
            haptic="impact"
            isFullWidth
            onPress={() => open(telUrl(NATIONAL_EMERGENCY), "parentContacts.callFailed")}
          />
        </Card>
      </Reveal>

      {scope.status === "loading" || contacts.isLoading ? (
        <Card className="gap-3" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
          <Skeleton className="h-5 w-40 rounded-lg" />
          <SkeletonText lines={3} />
          <Skeleton className="h-12 w-full rounded-full" />
          <View className="flex-row gap-2">
            <Skeleton className="h-14 flex-1 rounded-2xl" />
            <Skeleton className="h-14 flex-1 rounded-2xl" />
            <Skeleton className="h-14 flex-1 rounded-2xl" />
          </View>
        </Card>
      ) : contacts.isError && !data ? (
        <Card>
          <EmptyState
            isCompact
            icon={Building2}
            tone="danger"
            title={t("parentContacts.errorTitle")}
            description={t("parentContacts.errorBody")}
            action={{ label: t("common.retry"), onPress: () => void contacts.refetch() }}
          />
        </Card>
      ) : !office ? (
        <Card>
          <EmptyState
            isCompact
            icon={Building2}
            title={t("parentContacts.unavailableTitle")}
            description={t("parentContacts.unavailableBody")}
          />
        </Card>
      ) : (
        <>
          <Reveal index={1}>
            <Card className="gap-4">
              <View className="flex-row items-start gap-3">
                <IconWell icon={Building2} tone="brand" size={40} />
                <View className="min-w-0 flex-1 gap-1">
                  <Eyebrow>{t("parentContacts.office")}</Eyebrow>
                  <Text variant="headline">{office.name}</Text>
                  {address.length > 0 ? (
                    <View className="flex-row items-start gap-1.5">
                      <MapPin size={14} color={muted} strokeWidth={2} style={{ marginTop: 2 }} />
                      <Text variant="footnote" color="muted" className="min-w-0 flex-1" selectable>
                        {address.join("\n")}
                      </Text>
                    </View>
                  ) : null}
                  {office.phone ? (
                    <Text variant="subhead" style={{ fontVariant: ["tabular-nums"] }} selectable>
                      {office.phone}
                    </Text>
                  ) : null}
                  {office.email ? (
                    <Text variant="footnote" color="muted" selectable>
                      {office.email}
                    </Text>
                  ) : null}
                </View>
              </View>
              {office.phone ? (
                <Button
                  label={t("parentContacts.callOffice")}
                  icon={Phone}
                  size="lg"
                  haptic="impact"
                  isFullWidth
                  onPress={() => open(telUrl(office.phone), "parentContacts.callFailed")}
                />
              ) : (
                <Text variant="footnote" color="muted">
                  {t("parentContacts.noPhone")}
                </Text>
              )}
              {officeActions.length > 0 ? (
                <ContactActions
                  actions={officeActions}
                  accessibilityLabel={t("parentContacts.actions.groupFor", { who: office.name })}
                />
              ) : null}
            </Card>
          </Reveal>

          {data?.source === "rpc" ? (
            <Reveal index={2}>
              <View className="gap-2">
                <Text variant="footnote" color="muted" className="px-4 uppercase" accessibilityRole="header">
                  {t("parentContacts.onDuty")}
                </Text>
                <Card padded={false}>
                  {data.onDuty.length === 0 ? (
                    <EmptyState
                      isCompact
                      icon={UserRound}
                      title={t("parentContacts.noneOnDutyTitle")}
                      description={t("parentContacts.noneOnDutyBody")}
                    />
                  ) : (
                    data.onDuty.map((w, index) => (
                      <View key={`${w.name}-${index}`}>
                        {index > 0 ? <ListSeparator /> : null}
                        <WardenRow warden={w} officePhone={office.phone} childName={childName} />
                      </View>
                    ))
                  )}
                </Card>
              </View>
            </Reveal>
          ) : null}
        </>
      )}

      <Button
        label={t("parentContacts.messageWarden")}
        icon={MessageCircle}
        variant="tertiary"
        onPress={() => {
          router.back();
          shellNavigate(parentTab.chat);
        }}
      />
    </SheetScreen>
  );
}
