/**
 * Edit one Profile section (`/student/profile-edit?section=personal|academic|
 * emergency|address`), web's per-section edit dialog:
 *
 * - The section's own fields, plus any other field the save refused (web
 *   `visibleFields`), with web's live checks while typing.
 * - Save runs web's validation (schema over every field, stricter checks only
 *   on fields that changed) and writes `students` + `profiles` directly under
 *   RLS (`can_student_edit_profile`); duplicates and refusals from the
 *   database come back as field / toast errors. No optimistic update.
 * - Address: a 6-digit PIN looks up the district and state (India Post) and
 *   fills City and State once per PIN; the student can still change them.
 *
 * Needs `profile_edit` (web hides the Edit buttons without it).
 */
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { CircleAlert, CircleX, Lock, Save, X } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { KeyboardAwareField, KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import {
  useInsetSurface,
  AmbientGround,
  Banner,
  Button,
  Card,
  ChoiceChip,
  DateField,
  EmptyState,
  Screen,
  ScreenView,
  SkeletonCard,
  Text,
  TextInputField,
  useNotify,
  useScreenBottomPadding,
} from "@/design";
import { useStudentPermissions } from "@/features/permissions/student";
import {
  academicYearOptions,
  draftFromRecords,
  LIVE_FIELD_CHECK,
  matchCourses,
  matchState,
  PIN_LOOKUP_RE,
  PROFILE_FIELD_ERROR_KEY,
  PROFILE_FIELD_MAX,
  profileSection,
  validateProfileDraft,
  visibleFields,
  type ProfileDraft,
  type ProfileFieldName,
  type ProfileSection,
} from "@/features/profile/model";
import { ProfileWriteError, usePincodeLookup, useProfileExtra, useSaveStudentProfile } from "@/features/profile/queries";
import { useStudentSelf, type StudentSelf } from "@/lib/student-queries";
import { BLOOD_GROUPS, GENDERS, MAX_STUDENT_AGE_YEARS, MIN_STUDENT_AGE_YEARS } from "@/schemas/student-profile";
import { useCSSColor } from "@/theme/use-theme-colors";

/** "YYYY-MM-DD" of the device's calendar day `years` back (a birth date is not a property instant). */
function yearsAgoKey(years: number): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const TEXT_FIELD_PROPS: Partial<
  Record<
    ProfileFieldName,
    {
      keyboardType?: "default" | "phone-pad" | "email-address" | "number-pad";
      autoCapitalize?: "none" | "words" | "sentences";
      autoComplete?: "name" | "tel" | "email" | "postal-code" | "street-address";
      multiline?: boolean;
    }
  >
> = {
  fullName: { autoCapitalize: "words", autoComplete: "name" },
  phone: { keyboardType: "phone-pad", autoComplete: "tel" },
  email: { keyboardType: "email-address", autoCapitalize: "none", autoComplete: "email" },
  academicInstitute: { autoCapitalize: "words" },
  courseName: { autoCapitalize: "words" },
  emergencyContactName: { autoCapitalize: "words" },
  emergencyContactNumber: { keyboardType: "phone-pad", autoComplete: "tel" },
  addrLine1: { autoCapitalize: "sentences", autoComplete: "street-address", multiline: true },
  addrCity: { autoCapitalize: "words" },
  addrState: { autoCapitalize: "words" },
  addrPincode: { keyboardType: "number-pad", autoComplete: "postal-code" },
};

function ChoiceGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="gap-2">
      <Text variant="subhead" className="font-semibold">
        {label}
      </Text>
      <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={label}>
        {children}
      </View>
    </View>
  );
}

function ProfileEditForm({
  section,
  student,
  initial,
}: {
  section: ProfileSection;
  student: StudentSelf;
  initial: ProfileDraft;
}) {
  const { t } = useTranslation();
  const inset = useInsetSurface();
  const router = useRouter();
  const notify = useNotify();
  const bottomPadding = useScreenBottomPadding("safe");
  const muted = useCSSColor("mutedForeground");
  const save = useSaveStudentProfile(student.id);

  const [draft, setDraft] = useState<ProfileDraft>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isCourseFocused, setCourseFocused] = useState(false);
  const isBusy = save.isPending;

  const fields = visibleFields(section, errors);
  const isDirty = useMemo(
    () => (Object.keys(draft) as ProfileFieldName[]).some((k) => draft[k] !== initial[k]),
    [draft, initial],
  );

  const setField = (name: ProfileFieldName, value: string) => {
    setDraft((d) => ({ ...d, [name]: value }));
    setSubmitError(null);
    const key = PROFILE_FIELD_ERROR_KEY[name];
    const check = LIVE_FIELD_CHECK[name];
    const err = check ? check(value) : null;
    setErrors((prev) => {
      const next = { ...prev };
      if (err) next[key] = err;
      else delete next[key];
      return next;
    });
  };

  // PIN → City + State, applied once per settled PIN (web). The student may edit them afterwards.
  const pin = PIN_LOOKUP_RE.test(draft.addrPincode) ? draft.addrPincode : null;
  const lookup = usePincodeLookup(fields.includes("addrPincode") ? pin : null);
  const appliedPin = useRef<string | null>(initial.addrPincode || null);
  useEffect(() => {
    const result = lookup.data;
    if (!pin || !result?.found || appliedPin.current === pin) return;
    appliedPin.current = pin;
    setDraft((d) => ({
      ...d,
      addrCity: result.city ?? d.addrCity,
      addrState: result.state ?? d.addrState,
    }));
    setErrors((prev) => {
      const next = { ...prev };
      if (result.city) delete next[PROFILE_FIELD_ERROR_KEY.addrCity];
      if (result.state) delete next[PROFILE_FIELD_ERROR_KEY.addrState];
      return next;
    });
  }, [lookup.data, pin]);

  const pinStatus = (() => {
    if (!pin) return null;
    if (lookup.isFetching) return t("profile.pincode.looking");
    if (!lookup.data) return null;
    if (lookup.data.unavailable) return t("profile.pincode.unavailable");
    if (!lookup.data.found) return t("profile.pincode.notFound");
    return t("profile.pincode.found");
  })();

  const onSave = () => {
    if (isBusy) return;
    const result = validateProfileDraft(draft, initial);
    if (!result.ok) {
      setErrors(result.errors);
      setSubmitError(t("profile.errors.fixFields"));
      notify.error(t("profile.errors.fixFields"));
      return;
    }
    save.mutate(result.data, {
      onSuccess: () => {
        notify.success(t("profile.saved"));
        router.back();
      },
      onError: (error) => {
        const key = error instanceof ProfileWriteError ? error.messageKey : "profile.errors.saveFailed";
        if (error instanceof ProfileWriteError) setErrors((prev) => ({ ...prev, ...error.fieldErrors }));
        setSubmitError(t(key));
        notify.error(t(key));
      },
    });
  };

  const errorFor = (name: ProfileFieldName) => {
    const key = errors[PROFILE_FIELD_ERROR_KEY[name]];
    return key ? t(key, { min: MIN_STUDENT_AGE_YEARS, max: MAX_STUDENT_AGE_YEARS }) : null;
  };

  const renderField = (name: ProfileFieldName) => {
    const label = t(`profile.fields.${name}`);
    switch (name) {
      case "dateOfBirth": {
        const maxDate = yearsAgoKey(MIN_STUDENT_AGE_YEARS);
        const minDate = yearsAgoKey(MAX_STUDENT_AGE_YEARS);
        return draft.dateOfBirth ? (
          <View key={name} className="gap-2">
            <DateField
              label={label}
              value={draft.dateOfBirth}
              onChange={(v) => setField(name, v)}
              minimumDate={minDate}
              maximumDate={maxDate}
              errorMessage={errorFor(name)}
              isDisabled={isBusy}
            />
            <Button
              label={t("profile.form.clearDob")}
              icon={X}
              variant="ghost"
              size="sm"
              isDisabled={isBusy}
              onPress={() => setField(name, "")}
            />
          </View>
        ) : (
          <View key={name} className="gap-2">
            <Text variant="subhead" className="font-semibold">
              {label}
            </Text>
            <Button
              label={t("profile.form.addDob")}
              variant="secondary"
              isDisabled={isBusy}
              onPress={() => setField(name, maxDate)}
            />
            {errorFor(name) ? (
              <Text variant="footnote" color="destructive">
                {errorFor(name)}
              </Text>
            ) : null}
          </View>
        );
      }
      case "gender":
        return (
          <ChoiceGroup key={name} label={label}>
            {GENDERS.map((g) => (
              <ChoiceChip
                key={g}
                label={t(`profile.gender.${g}`)}
                isSelected={draft.gender === g}
                isDisabled={isBusy}
                onPress={() => setField(name, draft.gender === g ? "" : g)}
              />
            ))}
          </ChoiceGroup>
        );
      case "bloodGroup":
        return (
          <ChoiceGroup key={name} label={label}>
            {BLOOD_GROUPS.map((g) => (
              <ChoiceChip
                key={g}
                label={g}
                isSelected={draft.bloodGroup === g}
                isDisabled={isBusy}
                onPress={() => setField(name, draft.bloodGroup === g ? "" : g)}
              />
            ))}
          </ChoiceGroup>
        );
      case "academicYear": {
        const years = academicYearOptions(new Date(), initial.academicYear);
        return (
          <ChoiceGroup key={name} label={label}>
            {years.map((y) => (
              <ChoiceChip
                key={y}
                label={y}
                isSelected={draft.academicYear === y}
                isDisabled={isBusy}
                onPress={() => setField(name, draft.academicYear === y ? "" : y)}
              />
            ))}
          </ChoiceGroup>
        );
      }
      default: {
        const props = TEXT_FIELD_PROPS[name] ?? {};
        const baseMax = PROFILE_FIELD_MAX[name];
        const maxLength = baseMax === null ? undefined : Math.max(baseMax, initial[name].length);
        const suggestions =
          name === "courseName" && isCourseFocused
            ? matchCourses(draft.courseName, 6).filter((c) => c !== draft.courseName)
            : [];
        return (
          <View key={name} className="gap-2">
            <KeyboardAwareField>
              {({ onFocus }) => (
                <TextInputField
                  label={label}
                  value={draft[name]}
                  onChangeText={(v) => setField(name, v)}
                  onFocus={() => {
                    onFocus();
                    if (name === "courseName") setCourseFocused(true);
                  }}
                  onBlur={() => {
                    if (name === "courseName") setCourseFocused(false);
                    if (name === "addrState") {
                      const canonical = matchState(draft.addrState);
                      if (canonical && canonical !== draft.addrState) setField(name, canonical);
                    }
                  }}
                  errorMessage={errorFor(name)}
                  description={name === "addrPincode" ? (pinStatus ?? t("profile.pincode.hint")) : undefined}
                  isRequired={name === "fullName" || name === "phone"}
                  isDisabled={isBusy}
                  maxLength={maxLength}
                  minLines={props.multiline ? 2 : undefined}
                  multiline={props.multiline}
                  keyboardType={props.keyboardType}
                  autoCapitalize={props.autoCapitalize}
                  autoComplete={props.autoComplete}
                  autoCorrect={false}
                />
              )}
            </KeyboardAwareField>
            {suggestions.length > 0 ? (
              <View className="flex-row flex-wrap gap-2" accessibilityLabel={t("profile.form.courseSuggestions")}>
                {suggestions.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => setField("courseName", c)}
                    accessibilityRole="button"
                    accessibilityLabel={t("profile.form.useCourse", { course: c })}
                    className="items-center justify-center rounded-full border border-border bg-card px-3 active:opacity-70"
                    style={[{ minHeight: 44 }, inset.box]}
                  >
                    <Text variant="footnote">{c}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        );
      }
    }
  };

  return (
    <ScreenView>
      <Stack.Screen options={{ title: t(`profile.editTitle.${section}`) }} />
      <KeyboardAwareScroll contentContainerStyle={{ padding: 16, paddingBottom: bottomPadding, gap: 18 }}>
        {section === "personal" ? (
          <View className="flex-row items-start gap-2 px-1">
            <Lock size={14} color={muted} strokeWidth={2} />
            <Text variant="footnote" color="muted" className="min-w-0 flex-1">
              {t("profile.form.studentIdLocked", { id: student.admission_number })}
            </Text>
          </View>
        ) : null}
        {fields.map(renderField)}
        {submitError ? <Banner tone="danger" icon={CircleX} title={submitError} /> : null}
        <View className="gap-2">
          <Button
            label={isBusy ? t("profile.form.saving") : t("common.save")}
            icon={Save}
            size="lg"
            isFullWidth
            isLoading={isBusy}
            isDisabled={!isDirty && Object.keys(errors).length === 0}
            onPress={onSave}
          />
          <Button label={t("common.cancel")} variant="ghost" isFullWidth isDisabled={isBusy} onPress={() => router.back()} />
        </View>
      </KeyboardAwareScroll>
    </ScreenView>
  );
}

function StudentProfileEditScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ section?: string }>();
  const section = profileSection(params.section) ?? "personal";
  const perms = useStudentPermissions();
  const self = useStudentSelf();
  const extra = useProfileExtra();

  if (!perms.isLoading && !(perms.can("profile", "view") && perms.can("profile", "edit"))) {
    return (
      <Screen>
        <Card>
          <EmptyState icon={Lock} title={t("profile.editingOffTitle")} description={t("profile.editingLocked")} isCompact />
        </Card>
      </Screen>
    );
  }

  if (self.isLoading || extra.isLoading || perms.isLoading) {
    return (
      <Screen>
        <View accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
          <SkeletonCard lines={5} />
        </View>
      </Screen>
    );
  }

  const student = self.data ?? null;
  const profile = extra.data ?? null;
  if (!student || !profile) {
    return (
      <Screen>
        <Card>
          <EmptyState
            icon={CircleAlert}
            tone="danger"
            title={t("profile.loadError")}
            action={{
              label: t("common.retry"),
              onPress: () => {
                void self.refetch();
                void extra.refetch();
              },
            }}
            isCompact
          />
        </Card>
      </Screen>
    );
  }

  return (
    <ProfileEditForm
      key={`${student.id}:${section}`}
      section={section}
      student={student}
      initial={draftFromRecords(student, profile)}
    />
  );
}

export default function StudentProfileEditRoute() {
  return (
    <AmbientGround>
      <StudentProfileEditScreen />
    </AmbientGround>
  );
}
