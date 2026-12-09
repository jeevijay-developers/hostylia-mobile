/**
 * Visitor sheets (web VisitorDetailsDialog + RegisterVisitorDialog):
 *
 * - VisitorDetailSheet: who, whom they visit, purpose, phone (tap to call),
 *   the expected / in / out times on the property clock, and Check IN /
 *   Check OUT under the web rules (IN unless already in or out; OUT only
 *   when inside). Each movement writes a MANUAL gate event first.
 * - RegisterVisitorSheet: the web fields — host student (ACTIVE students of
 *   the property, searched on the server), name, phone, purpose and an
 *   optional expected time (this year or next). Validation is the shared
 *   `visitorRegisterSchema`; errors are shown inline.
 */
import { Check, LogIn, LogOut, Phone, Search, UserPlus } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, View } from "react-native";

import {
  Avatar,
  Banner,
  Button,
  Card,
  DateTimeField,
  haptics,
  KeyValueRow,
  ListRow,
  ListSeparator,
  Sheet,
  SheetScrollView,
  SkeletonListRow,
  Text,
  TextInputField,
  TonePill,
  useNotify,
} from "@/design";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { Formatters } from "@/lib/format";
import { useThemeColors } from "@/theme/use-theme-colors";
import {
  VISITOR_NAME_MAX,
  VISITOR_PHONE_MAX,
  VISITOR_PURPOSE_MAX,
  visitorFieldErrors,
  visitorRegisterSchema,
  type VisitorField,
} from "@/schemas/visitor";

import { StudentSearchField } from "../../students/components/StudentSearchField";
import { telHref } from "../../students/model";
import { canCheckInVisitor, canCheckOutVisitor, visitorVisual } from "../model";
import { gateActionErrorKey, useCheckVisitor, useRegisterVisitor } from "../mutations";
import { useVisitorHosts, type GateScope, type HostRow, type VisitorRow } from "../queries";

// ─── Detail ─────────────────────────────────────────────────────────────────

export function VisitorDetailSheet({
  visitor,
  fmt,
  canCheck,
  onClose,
}: {
  visitor: VisitorRow | null;
  fmt: Formatters;
  canCheck: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const check = useCheckVisitor();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [visitor]);

  const isBusy = check.isPending;
  const close = () => {
    if (!isBusy) onClose();
  };

  const run = (direction: "IN" | "OUT") => {
    if (!visitor || isBusy) return;
    setError(null);
    check.mutate(
      { visitorId: visitor.id, direction },
      {
        onSuccess: () => {
          notify.success(t(direction === "IN" ? "staffGate.done.checkedIn" : "staffGate.done.checkedOut", { name: visitor.name }));
          onClose();
        },
        onError: (e) => {
          haptics.error();
          setError(t(gateActionErrorKey(e, "staffGate.errors.visitorFailed")));
        },
      },
    );
  };

  const visual = visitor ? visitorVisual(visitor.status) : null;
  const showIn = !!visitor && canCheck && canCheckInVisitor(visitor.status);
  const showOut = !!visitor && canCheck && canCheckOutVisitor(visitor.status);
  const rows: { label: string; value: string }[] = visitor
    ? [
        { label: t("staffGate.visitors.fields.host"), value: visitor.hostName ?? "—" },
        ...(visitor.hostRoom ? [{ label: t("staffGate.visitors.fields.room"), value: visitor.hostRoom }] : []),
        { label: t("staffGate.visitors.fields.purpose"), value: visitor.purpose },
        { label: t("staffGate.visitors.fields.phone"), value: visitor.phone },
        ...(visitor.expectedAt ? [{ label: t("staffGate.visitors.fields.expected"), value: fmt.dateTime(visitor.expectedAt) }] : []),
        ...(visitor.checkedInAt ? [{ label: t("staffGate.visitors.fields.checkedIn"), value: fmt.dateTime(visitor.checkedInAt) }] : []),
        ...(visitor.checkedOutAt ? [{ label: t("staffGate.visitors.fields.checkedOut"), value: fmt.dateTime(visitor.checkedOutAt) }] : []),
        { label: t("staffGate.visitors.fields.registered"), value: fmt.dateTime(visitor.createdAt) },
      ]
    : [];

  return (
    <Sheet
      isOpen={visitor !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={visitor?.name}
      description={t("staffGate.visitors.detailTitle")}
      hasCloseButton={!isBusy}
      snapPoints={["75%"]}
    >
      {visitor && visual ? (
        <SheetScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
          <View className="flex-row">
            <TonePill tone={visual.tone} icon={visual.icon} label={t(visual.labelKey)} size="md" />
          </View>
          <Card padded={false}>
            {rows.map((r, i) => (
              <KeyValueRow key={r.label} label={r.label} value={r.value} hasDivider={i > 0} />
            ))}
          </Card>
          <Button
            label={t("staffGate.visitors.call")}
            icon={Phone}
            variant="secondary"
            isFullWidth
            onPress={() => {
              void Linking.openURL(telHref(visitor.phone)).catch(() => notify.error(t("staffGate.errors.callFailed")));
            }}
          />
          {showIn ? (
            <Button
              label={t("staffGate.actions.checkIn")}
              icon={LogIn}
              isFullWidth
              isLoading={isBusy}
              haptic="impact"
              onPress={() => run("IN")}
            />
          ) : null}
          {showOut ? (
            <Button
              label={t("staffGate.actions.checkOut")}
              icon={LogOut}
              isFullWidth
              isLoading={isBusy}
              haptic="impact"
              onPress={() => run("OUT")}
            />
          ) : null}
          {error ? <Banner tone="danger" description={error} /> : null}
        </SheetScrollView>
      ) : null}
    </Sheet>
  );
}

// ─── Register ───────────────────────────────────────────────────────────────

function HostPicker({
  scope,
  selected,
  onSelect,
  errorMessage,
  isDisabled,
}: {
  scope: GateScope;
  selected: HostRow | null;
  onSelect: (host: HostRow | null) => void;
  errorMessage: string | null;
  isDisabled: boolean;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const hosts = useVisitorHosts(scope, q, selected === null);
  const rows = useMemo(() => hosts.data?.pages.flatMap((p) => p.rows) ?? [], [hosts.data]);

  if (selected) {
    const label = t("staffGate.register.selected");
    return (
      <View className="gap-2">
        <Text variant="subhead" className="font-semibold">
          {t("staffGate.register.host")}
        </Text>
        <Card padded={false}>
          <ListRow
            leading={<Avatar name={selected.fullName} size="md" isDecorative />}
            title={selected.fullName}
            subtitle={[selected.admissionNumber, selected.room ? t("staffGate.room", { room: selected.room }) : null]
              .filter(Boolean)
              .join(" · ")}
            trailing={<TonePill tone="success" icon={Check} label={label} />}
            trailingAccessibilityLabel={label}
            hasChevron={false}
          />
        </Card>
        <Button
          label={t("staffGate.register.changeHost")}
          variant="ghost"
          size="sm"
          isDisabled={isDisabled}
          onPress={() => onSelect(null)}
        />
      </View>
    );
  }

  return (
    <View className="gap-2">
      <Text variant="subhead" className="font-semibold">
        {t("staffGate.register.host")}
      </Text>
      <StudentSearchField
        value={search}
        onChangeText={setSearch}
        placeholder={t("staffGate.register.hostSearch")}
        accessibilityLabel={t("staffGate.register.hostSearch")}
        clearLabel={t("common.clear")}
      />
      <Card padded={false}>
        {hosts.isPending ? (
          <View accessible accessibilityLabel={t("common.loading")}>
            <SkeletonListRow />
            <ListSeparator isInset />
            <SkeletonListRow />
          </View>
        ) : hosts.isError ? (
          <View className="gap-2 p-4">
            <Text variant="subhead" color="muted">
              {t("staffGate.errors.loadHosts")}
            </Text>
            <Button label={t("common.retry")} variant="secondary" size="sm" onPress={() => void hosts.refetch()} />
          </View>
        ) : rows.length === 0 ? (
          <View className="flex-row items-center gap-3 p-4">
            <Search size={18} color={colors.mutedForeground} strokeWidth={2} />
            <Text variant="subhead" color="muted" className="flex-1">
              {q ? t("staffGate.register.noHostMatch") : t("staffGate.register.noHosts")}
            </Text>
          </View>
        ) : (
          rows.map((h, i) => (
            <View key={h.id}>
              {i > 0 ? <ListSeparator isInset /> : null}
              <ListRow
                leading={<Avatar name={h.fullName} size="md" isDecorative />}
                title={h.fullName}
                subtitle={[h.admissionNumber, h.room ? t("staffGate.room", { room: h.room }) : null].filter(Boolean).join(" · ")}
                hasChevron={false}
                isDisabled={isDisabled}
                accessibilityHint={t("staffGate.register.pickHint")}
                onPress={() => {
                  haptics.selection();
                  onSelect(h);
                }}
              />
            </View>
          ))
        )}
      </Card>
      {hosts.hasNextPage ? (
        <Button
          label={t("staffGate.showMore")}
          variant="ghost"
          size="sm"
          isLoading={hosts.isFetchingNextPage}
          onPress={() => void hosts.fetchNextPage()}
        />
      ) : null}
      {errorMessage ? (
        <Text variant="footnote" color="destructive">
          {errorMessage}
        </Text>
      ) : null}
    </View>
  );
}

export function RegisterVisitorSheet({
  isOpen,
  onClose,
  scope,
}: {
  isOpen: boolean;
  onClose: () => void;
  scope: GateScope;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const register = useRegisterVisitor(scope.propertyId);
  const [host, setHost] = useState<HostRow | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [purpose, setPurpose] = useState("");
  const [hasExpected, setHasExpected] = useState(false);
  const [expectedAt, setExpectedAt] = useState<Date>(() => new Date());
  const [errors, setErrors] = useState<Partial<Record<VisitorField, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setHost(null);
      setName("");
      setPhone("");
      setPurpose("");
      setHasExpected(false);
      setExpectedAt(new Date());
      setErrors({});
      setFormError(null);
    }
  }, [isOpen]);

  const isBusy = register.isPending;
  const clearError = (field: VisitorField) => {
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
    if (formError) setFormError(null);
  };
  const close = () => {
    if (!isBusy) onClose();
  };

  const now = new Date();
  const maxDate = new Date(now.getFullYear() + 1, 11, 31, 23, 59);

  const submit = () => {
    if (isBusy) return;
    setFormError(null);
    const parsed = visitorRegisterSchema.safeParse({
      hostStudentId: host?.id ?? "",
      name,
      phone,
      purpose,
      expectedAt: hasExpected ? expectedAt : null,
    });
    if (!parsed.success) {
      setErrors(visitorFieldErrors(parsed.error));
      haptics.warning();
      return;
    }
    setErrors({});
    const visitorName = parsed.data.name;
    register.mutate(parsed.data, {
      onSuccess: () => {
        notify.success(t("staffGate.done.registered", { name: visitorName }));
        onClose();
      },
      onError: (e) => {
        haptics.error();
        setFormError(t(gateActionErrorKey(e, "staffGate.errors.registerFailed")));
      },
    });
  };

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t("staffGate.register.title")}
      description={t("staffGate.register.body")}
      hasCloseButton={!isBusy}
      snapPoints={["92%"]}
    >
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14, paddingBottom: 32 }}>
        <HostPicker
          scope={scope}
          selected={host}
          onSelect={(h) => {
            setHost(h);
            clearError("hostStudentId");
          }}
          errorMessage={errors.hostStudentId ? t(errors.hostStudentId) : null}
          isDisabled={isBusy}
        />
        <TextInputField
          label={t("staffGate.register.name")}
          placeholder={t("staffGate.register.namePlaceholder")}
          value={name}
          onChangeText={(v) => {
            setName(v);
            clearError("name");
          }}
          maxLength={VISITOR_NAME_MAX}
          autoCapitalize="words"
          textContentType="name"
          errorMessage={errors.name ? t(errors.name) : null}
          isRequired
          isDisabled={isBusy}
        />
        <TextInputField
          label={t("staffGate.register.phone")}
          placeholder={t("staffGate.register.phonePlaceholder")}
          value={phone}
          onChangeText={(v) => {
            setPhone(v);
            clearError("phone");
          }}
          maxLength={VISITOR_PHONE_MAX}
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          errorMessage={errors.phone ? t(errors.phone) : null}
          isRequired
          isDisabled={isBusy}
        />
        <TextInputField
          label={t("staffGate.register.purpose")}
          placeholder={t("staffGate.register.purposePlaceholder")}
          value={purpose}
          onChangeText={(v) => {
            setPurpose(v);
            clearError("purpose");
          }}
          maxLength={VISITOR_PURPOSE_MAX}
          errorMessage={errors.purpose ? t(errors.purpose) : null}
          isRequired
          isDisabled={isBusy}
        />
        {hasExpected ? (
          <View className="gap-2">
            <DateTimeField
              label={t("staffGate.register.expected")}
              description={t("staffGate.register.expectedHelp")}
              value={expectedAt}
              onChange={(d) => {
                setExpectedAt(d);
                clearError("expectedAt");
              }}
              maximumDate={maxDate}
              errorMessage={errors.expectedAt ? t(errors.expectedAt) : null}
              isDisabled={isBusy}
            />
            <Button
              label={t("staffGate.register.removeExpected")}
              variant="ghost"
              size="sm"
              isDisabled={isBusy}
              onPress={() => {
                setHasExpected(false);
                clearError("expectedAt");
              }}
            />
          </View>
        ) : (
          <Button
            label={t("staffGate.register.addExpected")}
            variant="outline"
            isFullWidth
            isDisabled={isBusy}
            onPress={() => {
              setExpectedAt(new Date());
              setHasExpected(true);
            }}
          />
        )}
        {formError ? <Banner tone="danger" description={formError} /> : null}
        <Button
          label={t("staffGate.register.submit")}
          icon={UserPlus}
          isFullWidth
          isLoading={isBusy}
          haptic="impact"
          onPress={submit}
        />
      </SheetScrollView>
    </Sheet>
  );
}
