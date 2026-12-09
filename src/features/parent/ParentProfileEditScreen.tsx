/**
 * Parent Edit profile (`/parent/profile-edit`, web ParentProfileEditSheet):
 * the guardian's own name, email, occupation and home address, validated with
 * `guardianSelfEditSchema` (web parity) and saved to the caller's own
 * `guardians` row. The mobile number is shown read-only: it is the sign-in
 * identity and only the hostel can change it (the DB trigger refuses it too).
 * Relationship and portal access are per child and staff-controlled, so they
 * are not here. The draft starts from the record as opened; a background
 * refetch never overwrites typing.
 */
import { CircleAlert, CircleX, Lock, Save } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { KeyboardAwareField, KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import {
  Banner,
  Button,
  Card,
  EmptyState,
  haptics,
  Screen,
  ScreenView,
  Skeleton,
  Text,
  TextInputField,
  useNotify,
  useScreenBottomPadding,
} from "@/design";
import { formatIndianMobile } from "@/features/profile/model";
import { goBackOrReplace } from "@/lib/navigation";
import { parentStack } from "@/lib/routes";
import { guardianSelfEditSchema, type GuardianEditField } from "@/schemas/guardian";
import { useCSSColor } from "@/theme/use-theme-colors";

import { guardianProfileErrorKey, useOwnGuardian, useSaveGuardianProfile, type GuardianRecord } from "./profile";
import { useParentScope } from "./scope";

type Draft = Record<GuardianEditField, string>;

function draftFrom(g: GuardianRecord): Draft {
  return {
    fullName: g.fullName ?? "",
    email: g.email ?? "",
    occupation: g.occupation ?? "",
    line1: g.address?.line1 ?? "",
    city: g.address?.city ?? "",
    state: g.address?.state ?? "",
    pincode: g.address?.pincode ?? "",
  };
}

const DETAIL_FIELDS: ReadonlyArray<{
  key: GuardianEditField;
  labelKey: string;
  isRequired?: boolean;
  keyboardType?: "default" | "email-address";
  autoCapitalize?: "none" | "words" | "sentences";
  autoComplete?: "name" | "email";
  maxLength: number;
}> = [
  { key: "fullName", labelKey: "parentProfile.fullName", isRequired: true, autoCapitalize: "words", autoComplete: "name", maxLength: 80 },
  { key: "email", labelKey: "parentProfile.email", keyboardType: "email-address", autoCapitalize: "none", autoComplete: "email", maxLength: 255 },
  { key: "occupation", labelKey: "parentProfile.occupation", autoCapitalize: "words", maxLength: 120 },
];

const ADDRESS_FIELDS: ReadonlyArray<{
  key: GuardianEditField;
  labelKey: string;
  keyboardType?: "default" | "number-pad";
  autoComplete?: "street-address" | "postal-code";
  maxLength: number;
}> = [
  { key: "line1", labelKey: "parentProfile.addressLine", autoComplete: "street-address", maxLength: 200 },
  { key: "city", labelKey: "parentProfile.city", maxLength: 80 },
  { key: "state", labelKey: "parentProfile.state", maxLength: 80 },
  { key: "pincode", labelKey: "parentProfile.pincode", keyboardType: "number-pad", autoComplete: "postal-code", maxLength: 12 },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-4">
      <Text variant="headline" accessibilityRole="header">
        {title}
      </Text>
      {children}
    </Card>
  );
}

function EditForm({ guardian, tenantId, userId }: { guardian: GuardianRecord; tenantId: string | null; userId: string | null }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const bottomPadding = useScreenBottomPadding("safe");
  const muted = useCSSColor("mutedForeground");
  const save = useSaveGuardianProfile(tenantId, userId);
  const [initial] = useState<Draft>(() => draftFrom(guardian));
  const [draft, setDraft] = useState<Draft>(initial);
  const [errors, setErrors] = useState<Partial<Record<GuardianEditField, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const isDirty = (Object.keys(draft) as GuardianEditField[]).some((k) => draft[k] !== initial[k]);

  const setField = (key: GuardianEditField, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => {
      if (!e[key]) return e;
      const next = { ...e };
      delete next[key];
      return next;
    });
  };

  const onSave = () => {
    // Double-tap lock: one save at a time.
    if (save.isPending) return;
    setSubmitError(null);
    const parsed = guardianSelfEditSchema.safeParse({
      fullName: draft.fullName,
      email: draft.email,
      occupation: draft.occupation,
      address: { line1: draft.line1, city: draft.city, state: draft.state, pincode: draft.pincode },
    });
    if (!parsed.success) {
      const next: Partial<Record<GuardianEditField, string>> = {};
      for (const issue of parsed.error.issues) {
        const [head, sub] = issue.path;
        const field = head === "address" && typeof sub === "string" ? sub : head;
        if (typeof field === "string" && !(field in next)) next[field as GuardianEditField] = issue.message;
      }
      setErrors(next);
      setSubmitError(t("parentProfile.errors.fixFields"));
      haptics.warning();
      return;
    }
    save.mutate(
      { guardianId: guardian.id, values: parsed.data },
      {
        onSuccess: () => {
          haptics.success();
          notify.success(t("parentProfile.saved"));
          goBackOrReplace(parentStack.profile);
        },
        onError: (error) => {
          haptics.error();
          setSubmitError(t(guardianProfileErrorKey(error, "parentProfile.errors.saveFailed")));
        },
      },
    );
  };

  const isBusy = save.isPending;
  const errorFor = (k: GuardianEditField) => {
    const key = errors[k];
    return key ? t(key) : null;
  };

  const renderText = (f: (typeof DETAIL_FIELDS)[number] | (typeof ADDRESS_FIELDS)[number]) => (
    <KeyboardAwareField key={f.key}>
      {({ onFocus }) => (
        <TextInputField
          label={t(f.labelKey)}
          value={draft[f.key]}
          onChangeText={(v) => setField(f.key, v)}
          onFocus={onFocus}
          errorMessage={errorFor(f.key)}
          isRequired={"isRequired" in f && !!f.isRequired}
          isDisabled={isBusy}
          maxLength={Math.max(f.maxLength, initial[f.key].length)}
          keyboardType={f.keyboardType}
          autoCapitalize={"autoCapitalize" in f ? f.autoCapitalize : undefined}
          autoComplete={f.autoComplete}
          autoCorrect={false}
        />
      )}
    </KeyboardAwareField>
  );

  return (
    <ScreenView>
      <KeyboardAwareScroll contentContainerStyle={{ padding: 16, paddingBottom: bottomPadding, gap: 16 }}>
        <Text variant="subhead" color="muted" className="px-1">
          {t("parentProfile.editDescription")}
        </Text>
        <Section title={t("parentProfile.guardianDetails")}>
          {DETAIL_FIELDS.map(renderText)}
          <TextInputField
            label={t("parentProfile.mobile")}
            value={formatIndianMobile(guardian.phone) ?? guardian.phone ?? ""}
            placeholder={t("parentProfile.notProvided")}
            description={t("parentProfile.mobileLocked")}
            trailing={<Lock size={16} color={muted} strokeWidth={2} />}
            isDisabled
          />
        </Section>
        <Section title={t("parentProfile.address")}>{ADDRESS_FIELDS.map(renderText)}</Section>
        {submitError ? <Banner tone="danger" icon={CircleX} title={submitError} /> : null}
        <View className="gap-2">
          <Button
            label={t("parentProfile.save")}
            icon={Save}
            size="lg"
            isFullWidth
            isLoading={isBusy}
            isDisabled={!isDirty}
            onPress={onSave}
          />
          <Button
            label={t("common.cancel")}
            variant="ghost"
            isFullWidth
            isDisabled={isBusy}
            onPress={() => goBackOrReplace(parentStack.profile)}
          />
        </View>
      </KeyboardAwareScroll>
    </ScreenView>
  );
}

export function ParentProfileEditScreen() {
  const { t } = useTranslation();
  const scope = useParentScope();
  const guardianQ = useOwnGuardian(scope.tenantId, scope.userId);

  if (guardianQ.isLoading) {
    return (
      <Screen bottomInset="safe">
        <Card className="gap-4" accessible accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
          {Array.from({ length: 5 }, (_, i) => (
            <View key={i} className="gap-2">
              <Skeleton className="h-4 w-28 rounded-md" />
              <Skeleton className="h-11 w-full rounded-xl" />
            </View>
          ))}
        </Card>
      </Screen>
    );
  }
  if (!guardianQ.data) {
    return (
      <Screen bottomInset="safe">
        <Card padded={false}>
          <EmptyState
            icon={CircleAlert}
            tone={guardianQ.isError ? "danger" : "neutral"}
            title={guardianQ.isError ? t("parentProfile.loadErrorTitle") : t("parentProfile.missingTitle")}
            description={guardianQ.isError ? undefined : t("parentProfile.missingBody")}
            action={guardianQ.isError ? { label: t("common.retry"), onPress: () => void guardianQ.refetch() } : undefined}
            isCompact
          />
        </Card>
      </Screen>
    );
  }
  return <EditForm guardian={guardianQ.data} tenantId={scope.tenantId} userId={scope.userId} />;
}
