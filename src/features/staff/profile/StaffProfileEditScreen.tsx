/**
 * Staff Edit Profile (web warden profile edit dialog, admin.profile edit,
 * AccountantProfileEditSheet): the same fields and rules as the role's web
 * schema (src/schemas/staff-profile.ts): Warden `wardenProfileEditSchema`
 * (email, phone and emergency contact required, address); Hostel Admin
 * `adminProfileEditSchema` (email read-only, contact optional, no address);
 * Accountant `accountantProfileEditSchema` (email read-only, contact
 * optional, address). Validated on save with per-field errors; DOB with the
 * date picker; gender and blood group as chips (tap again to clear). Writes
 * the caller's own `profiles` row only. Employee ID, role and assignments
 * are not editable.
 */
import { CircleAlert, CircleX, Save } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { KeyboardAwareField, KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import {
  Banner,
  Button,
  Card,
  ChoiceChip,
  DateField,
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
import { useWorkspace } from "@/features/auth/use-workspace";
import { goBackOrReplace } from "@/lib/navigation";
import { propertyToday } from "@/lib/property-time";
import { BLOOD_GROUPS, GENDERS } from "@/schemas/student-profile";
import {
  accountantProfileEditSchema,
  adminProfileEditSchema,
  profileFormRules,
  staffProfileEditSchema,
  type ProfileRole,
  type StaffProfileField,
} from "@/schemas/staff-profile";

import { useSaveStaffProfile, type StaffProfileSave } from "./mutations";
import { staffProfileErrorKey, useStaffProfile, type StaffProfile } from "./queries";
import { staffProfileHref, type StaffProfileScreenProps } from "./StaffProfileScreen";

interface Draft {
  fullName: string;
  phone: string;
  email: string;
  emergencyContactName: string;
  emergencyContactNumber: string;
  alternatePhone: string;
  dateOfBirth: string;
  gender: string;
  bloodGroup: string;
  line1: string;
  city: string;
  state: string;
  pincode: string;
}

type TextKey = Exclude<keyof Draft, "dateOfBirth" | "gender" | "bloodGroup">;

function draftFrom(p: StaffProfile): Draft {
  return {
    fullName: p.fullName ?? "",
    phone: p.phone ?? "",
    email: p.email ?? "",
    emergencyContactName: p.emergencyContactName ?? "",
    emergencyContactNumber: p.emergencyContactNumber ?? "",
    alternatePhone: p.alternatePhone ?? "",
    dateOfBirth: p.dateOfBirth ?? "",
    gender: p.gender ?? "",
    bloodGroup: p.bloodGroup ?? "",
    line1: p.address?.line1 ?? "",
    city: p.address?.city ?? "",
    state: p.address?.state ?? "",
    pincode: p.address?.pincode ?? "",
  };
}

const TEXT_FIELDS: ReadonlyArray<{
  key: TextKey;
  labelKey: string;
  isRequired?: boolean;
  /** Required for a Warden only (optional on the Admin / Accountant forms). */
  isContact?: boolean;
  keyboardType?: "default" | "email-address" | "phone-pad" | "number-pad";
  autoCapitalize?: "none" | "words" | "sentences";
  autoComplete?: "name" | "tel" | "email" | "postal-code" | "street-address";
  maxLength: number;
}> = [
  { key: "fullName", labelKey: "warden.profile.fullName", isRequired: true, autoCapitalize: "words", autoComplete: "name", maxLength: 80 },
  { key: "phone", labelKey: "warden.profile.phone", isRequired: true, keyboardType: "phone-pad", autoComplete: "tel", maxLength: 16 },
  { key: "email", labelKey: "warden.profile.email", isRequired: true, keyboardType: "email-address", autoCapitalize: "none", autoComplete: "email", maxLength: 255 },
  { key: "emergencyContactName", labelKey: "warden.profile.emergencyName", isContact: true, autoCapitalize: "words", maxLength: 120 },
  { key: "emergencyContactNumber", labelKey: "warden.profile.emergencyNumber", isContact: true, keyboardType: "phone-pad", maxLength: 16 },
  { key: "alternatePhone", labelKey: "warden.profile.alternatePhone", keyboardType: "phone-pad", maxLength: 16 },
];

const ADDRESS_FIELDS: ReadonlyArray<{
  key: TextKey;
  labelKey: string;
  keyboardType?: "default" | "number-pad";
  autoComplete?: "street-address" | "postal-code";
  maxLength: number;
}> = [
  { key: "line1", labelKey: "warden.profile.addressLine", autoComplete: "street-address", maxLength: 200 },
  { key: "city", labelKey: "warden.profile.city", maxLength: 80 },
  { key: "state", labelKey: "warden.profile.state", maxLength: 80 },
  { key: "pincode", labelKey: "warden.profile.pincode", keyboardType: "number-pad", autoComplete: "postal-code", maxLength: 12 },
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

/** The role's form, validated with the role's schema (web parity). */
function parseForRole(role: ProfileRole, draft: Draft) {
  const common = {
    fullName: draft.fullName,
    phone: draft.phone,
    alternatePhone: draft.alternatePhone,
    dateOfBirth: draft.dateOfBirth,
    gender: draft.gender || undefined,
    bloodGroup: draft.bloodGroup || undefined,
    emergencyContactName: draft.emergencyContactName,
    emergencyContactNumber: draft.emergencyContactNumber,
  };
  const address = { line1: draft.line1, city: draft.city, state: draft.state, pincode: draft.pincode };
  if (role === "HOSTEL_ADMIN") {
    const r = adminProfileEditSchema.safeParse(common);
    return r.success ? { ok: true as const, save: { role, values: r.data } satisfies StaffProfileSave } : { ok: false as const, issues: r.error.issues };
  }
  if (role === "ACCOUNTANT") {
    const r = accountantProfileEditSchema.safeParse({ ...common, address });
    return r.success ? { ok: true as const, save: { role, values: r.data } satisfies StaffProfileSave } : { ok: false as const, issues: r.error.issues };
  }
  const r = staffProfileEditSchema.safeParse({ ...common, email: draft.email, address });
  return r.success
    ? { ok: true as const, save: { role: "WARDEN" as const, values: r.data } satisfies StaffProfileSave }
    : { ok: false as const, issues: r.error.issues };
}

function EditForm({
  role,
  profile,
  scope,
}: {
  role: ProfileRole;
  profile: StaffProfile;
  scope: { tenantId: string | null; propertyId: string | null; userId: string | null };
}) {
  const { t } = useTranslation();
  const rules = profileFormRules(role);
  const backHref = staffProfileHref(role);
  const notify = useNotify();
  const bottomPadding = useScreenBottomPadding("safe");
  const save = useSaveStaffProfile(scope);
  // The form starts from the profile as it was when opened; later refetches don't overwrite typing.
  const [initial] = useState<Draft>(() => draftFrom(profile));
  const [draft, setDraft] = useState<Draft>(initial);
  const [errors, setErrors] = useState<Partial<Record<StaffProfileField, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isDirty = (Object.keys(draft) as Array<keyof Draft>).some((k) => draft[k] !== initial[k]);

  const setField = (key: keyof Draft, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => {
      const field: StaffProfileField = key;
      if (!e[field]) return e;
      const next = { ...e };
      delete next[field];
      return next;
    });
  };

  const onSave = () => {
    setSubmitError(null);
    const parsed = parseForRole(role, draft);
    if (!parsed.ok) {
      const next: Partial<Record<StaffProfileField, string>> = {};
      for (const issue of parsed.issues) {
        const [head, sub] = issue.path;
        const field = head === "address" && typeof sub === "string" ? sub : head;
        if (typeof field === "string" && !(field in next)) next[field as StaffProfileField] = issue.message;
      }
      setErrors(next);
      setSubmitError(t("staffProfile.errors.fixFields"));
      haptics.warning();
      return;
    }
    save.mutate(parsed.save, {
      onSuccess: () => {
        haptics.success();
        notify.success(t("staffProfile.saved"));
        goBackOrReplace(backHref);
      },
      onError: (error) => {
        haptics.error();
        setSubmitError(t(staffProfileErrorKey(error, "staffProfile.errors.saveFailed")));
      },
    });
  };

  const isBusy = save.isPending;
  const errorFor = (k: StaffProfileField) => (errors[k] ? t(errors[k] ?? "") : null);

  const renderText = (f: (typeof TEXT_FIELDS)[number] | (typeof ADDRESS_FIELDS)[number]) => (
    <KeyboardAwareField key={f.key}>
      {({ onFocus }) => (
        <TextInputField
          label={t(f.labelKey)}
          value={draft[f.key]}
          onChangeText={(v) => setField(f.key, v)}
          onFocus={onFocus}
          errorMessage={errorFor(f.key)}
          isRequired={("isRequired" in f && f.isRequired) || ("isContact" in f && !!f.isContact && rules.isContactRequired)}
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
        <Section title={t("warden.profile.contactIdentity")}>
          {TEXT_FIELDS.filter((f) => f.key !== "email" || rules.isEmailEditable).map(renderText)}
          {rules.isEmailEditable ? null : (
            <TextInputField
              label={t("warden.profile.email")}
              value={profile.email ?? ""}
              placeholder={t("profile.notAdded")}
              description={t("staffProfile.emailReadOnly")}
              isDisabled
            />
          )}
        </Section>
        <Section title={t("warden.profile.additional")}>
          <DateField
            label={t("warden.profile.dob")}
            value={draft.dateOfBirth}
            onChange={(v) => setField("dateOfBirth", v)}
            maximumDate={propertyToday()}
            minimumDate="1940-01-01"
            errorMessage={errorFor("dateOfBirth")}
            isDisabled={isBusy}
          />
          <View className="gap-2">
            <Text variant="footnote" color="muted">
              {t("warden.profile.gender")}
            </Text>
            <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("warden.profile.gender")}>
              {GENDERS.map((g) => (
                <ChoiceChip
                  key={g}
                  label={t(`profile.gender.${g}`)}
                  isSelected={draft.gender === g}
                  isDisabled={isBusy}
                  onPress={() => setField("gender", draft.gender === g ? "" : g)}
                />
              ))}
            </View>
          </View>
          <View className="gap-2">
            <Text variant="footnote" color="muted">
              {t("warden.profile.bloodGroup")}
            </Text>
            <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("warden.profile.bloodGroup")}>
              {BLOOD_GROUPS.map((b) => (
                <ChoiceChip
                  key={b}
                  label={b}
                  isSelected={draft.bloodGroup === b}
                  isDisabled={isBusy}
                  onPress={() => setField("bloodGroup", draft.bloodGroup === b ? "" : b)}
                />
              ))}
            </View>
          </View>
        </Section>
        {rules.hasAddress ? <Section title={t("warden.profile.address")}>{ADDRESS_FIELDS.map(renderText)}</Section> : null}
        {submitError ? <Banner tone="danger" icon={CircleX} title={submitError} /> : null}
        <View className="gap-2">
          <Button
            label={t("warden.profile.saveChanges")}
            icon={Save}
            size="lg"
            isFullWidth
            isLoading={isBusy}
            isDisabled={!isDirty}
            onPress={onSave}
          />
          <Button label={t("common.cancel")} variant="ghost" isFullWidth isDisabled={isBusy} onPress={() => goBackOrReplace(backHref)} />
        </View>
      </KeyboardAwareScroll>
    </ScreenView>
  );
}

export function StaffProfileEditScreen({ role, tenantId, propertyId }: StaffProfileScreenProps) {
  const { t } = useTranslation();
  const { userId } = useWorkspace();
  const scope = { tenantId, propertyId, userId };
  const profileQ = useStaffProfile(scope);

  if (profileQ.isLoading) {
    return (
      <Screen bottomInset="safe">
        <Card className="gap-4" accessible accessibilityLabel={t("common.loading")}>
          {Array.from({ length: 6 }, (_, i) => (
            <View key={i} className="gap-2">
              <Skeleton className="h-4 w-28 rounded-md" />
              <Skeleton className="h-11 w-full rounded-xl" />
            </View>
          ))}
        </Card>
      </Screen>
    );
  }
  if (!profileQ.data) {
    return (
      <Screen bottomInset="safe">
        <Card padded={false}>
          <EmptyState
            icon={CircleAlert}
            tone="danger"
            title={t(staffProfileErrorKey(profileQ.error, "staffProfile.errors.load"))}
            action={{ label: t("common.retry"), onPress: () => void profileQ.refetch() }}
            isCompact
          />
        </Card>
      </Screen>
    );
  }
  return <EditForm role={role} profile={profileQ.data} scope={scope} />;
}
