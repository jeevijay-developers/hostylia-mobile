/**
 * Staff edit student (web StudentEditDialog + guardian edit) through B11 only:
 * `fn_update_student_details` / `fn_update_guardian_details` validate,
 * de-duplicate, scope-check and audit server-side. A direct `students` /
 * `guardians` update is never sent (V2-BACKEND-CONTRACT §5.2).
 *
 * - B11 not deployed (backend_capabilities): the form is replaced by
 *   "Continue on web".
 * - Guardian phone change: confirmed first. For a guardian WITHOUT a portal
 *   account, whoever later verifies the new number by OTP is linked as this
 *   student's guardian (contract open point 7, web parity), so the warning
 *   asks the editor to confirm the number with the guardian. For a linked
 *   guardian the login phone is not changed (warning
 *   PORTAL_LOGIN_PHONE_UNCHANGED → info toast).
 * - GUARDIAN_SCOPE_FORBIDDEN (guardian shared with a student outside the
 *   editor's scope): message + Continue on web.
 */
import { Stack, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { CircleAlert, ExternalLink, Lock, Save, TriangleAlert, UserRound } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { LoadErrorState } from "@/components/LoadErrorState";
import {
  Banner,
  Button,
  Card,
  ChoiceChip,
  DateField,
  EmptyState,
  haptics,
  Screen,
  SectionHeader,
  Sheet,
  SkeletonCard,
  Text,
  ScreenView,
  useNotify,
  useScreenBottomPadding,
} from "@/design";
import { KeyboardAwareScroll, KeyboardAwareTextField } from "@/components/ui/KeyboardAwareScroll";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { isUuid } from "@/lib/uuid";
import { WEB_APP_ORIGIN } from "@/lib/web-app";

import { useStaffToday } from "../shared/today";
import type { StaffModuleProps } from "../staff-scope";
import {
  displayIndianPhone,
  guardianAddressPayload,
  normalizeIndianPhone,
  readGuardianAddress,
  studentPermissions,
  validateGuardianDraft,
  validateStudentDraft,
  type GuardianEditDraft,
  type GuardianEditField,
  type StudentEditDraft,
  type StudentEditField,
} from "./model";
import { errorCode, studentActionError, useUpdateGuardianDetails, useUpdateStudentDetails } from "./mutations";
import { useStudentDetail, useStudentGuardians, type StudentDetail, type StudentGuardianLink } from "./queries";

const GENDERS = ["MALE", "FEMALE", "OTHER"] as const;

function studentDraftOf(s: StudentDetail): StudentEditDraft {
  const gender = s.gender === "MALE" || s.gender === "FEMALE" || s.gender === "OTHER" ? s.gender : "";
  return {
    fullName: s.full_name,
    admissionNumber: s.admission_number,
    phone: s.phone ? displayIndianPhone(s.phone) : "",
    email: s.email ?? "",
    dateOfBirth: s.date_of_birth ?? "",
    gender,
    institute: s.academic_institute ?? "",
    course: s.course_name ?? "",
    academicYear: s.academic_year ?? "",
  };
}

function guardianDraftOf(link: StudentGuardianLink): GuardianEditDraft | null {
  const g = link.guardian;
  if (!g) return null;
  return {
    fullName: g.full_name,
    phone: displayIndianPhone(g.phone),
    email: g.email ?? "",
    relationship: link.relationship,
    occupation: g.occupation ?? "",
    ...readGuardianAddress(g.address),
  };
}

const orNull = (v: string) => (v.trim() ? v.trim() : null);

export function StudentEditScreen({ role, tenantId, propertyId, permissions }: StaffModuleProps) {
  const { t } = useTranslation();
  const notify = useNotify();
  const params = useLocalSearchParams<{ id?: string; name?: string }>();
  const studentId = isUuid(params.id) ? params.id : null;
  const perms = studentPermissions(role, permissions.can);
  const scope = { tenantId, propertyId };
  const day = useStaffToday(propertyId);
  const b11 = useBackendCapability("B11");
  const isB11 = b11.status === "available";

  const detail = useStudentDetail(scope, studentId);
  // Guardians load only once the property-pinned student row has (SEC-2).
  const guardians = useStudentGuardians(scope, detail.data ? studentId : null);
  const saveStudent = useUpdateStudentDetails();
  const saveGuardian = useUpdateGuardianDetails();
  const formBottomPadding = useScreenBottomPadding("safe");

  const [student, setStudent] = useState<StudentEditDraft | null>(null);
  const [studentErrors, setStudentErrors] = useState<Partial<Record<StudentEditField, string>>>({});
  const [guardian, setGuardian] = useState<GuardianEditDraft | null>(null);
  const [guardianErrors, setGuardianErrors] = useState<Partial<Record<GuardianEditField, string>>>({});
  const [isPhoneConfirmOpen, setPhoneConfirmOpen] = useState(false);

  const primary = guardians.data?.find((g) => g.isPrimary) ?? guardians.data?.[0] ?? null;

  // Seed each form once, when its data first arrives.
  useEffect(() => {
    if (detail.data && student === null) setStudent(studentDraftOf(detail.data));
  }, [detail.data, student]);
  useEffect(() => {
    if (primary && guardian === null) setGuardian(guardianDraftOf(primary));
  }, [primary, guardian]);

  const title = t("warden.studentDetail.editTitle");
  const header = <Stack.Screen options={{ title }} />;
  const webUrl = studentId
    ? `${WEB_APP_ORIGIN}/${role === "HOSTEL_ADMIN" ? "admin" : "warden"}/students/${encodeURIComponent(studentId)}`
    : WEB_APP_ORIGIN;
  const openWeb = () => {
    void WebBrowser.openBrowserAsync(webUrl).catch(() => notify.error(t("staffStudents.errors.webFailed")));
  };

  if (!perms.canEdit && !perms.canEditGuardian) {
    return (
      <Screen bottomInset="safe">
        {header}
        <EmptyState icon={Lock} title={t("warden.studentDetail.editDenied")} />
      </Screen>
    );
  }
  if (b11.status === "loading" || detail.isLoading) {
    return (
      <Screen bottomInset="safe">
        {header}
        <View accessible accessibilityLabel={t("common.loading")} className="gap-4">
          <SkeletonCard lines={5} />
          <SkeletonCard lines={4} />
        </View>
      </Screen>
    );
  }
  if (!isB11) {
    return (
      <Screen bottomInset="safe">
        {header}
        <EmptyState
          icon={ExternalLink}
          title={t("staffStudents.edit.onWebTitle")}
          description={t("staffStudents.edit.onWebBody")}
          action={{ label: t("shell.continueOnWeb"), onPress: openWeb }}
        />
      </Screen>
    );
  }
  if (detail.isError || !detail.data || !student) {
    return (
      <Screen bottomInset="safe">
        {header}
        {detail.isError ? (
          <LoadErrorState
            error={detail.error}
            title={t("staffStudents.detail.loadError")}
            onRetry={() => void detail.refetch()}
            where="StudentEditScreen"
            isCompact={false}
          />
        ) : (
          <EmptyState icon={UserRound} title={t("staffStudents.detail.notFound")} />
        )}
      </Screen>
    );
  }
  if (detail.data.deleted_at !== null) {
    return (
      <Screen bottomInset="safe">
        {header}
        <EmptyState icon={Lock} title={t("staffStudents.codes.STUDENT_ARCHIVED")} />
      </Screen>
    );
  }

  const record = detail.data;
  const patchStudent = (patch: Partial<StudentEditDraft>) => {
    setStudent((d) => (d ? { ...d, ...patch } : d));
    const keys = Object.keys(patch) as StudentEditField[];
    if (keys.some((k) => studentErrors[k])) {
      setStudentErrors((e) => {
        const next = { ...e };
        for (const k of keys) delete next[k];
        return next;
      });
    }
  };
  const patchGuardian = (patch: Partial<GuardianEditDraft>) => {
    setGuardian((d) => (d ? { ...d, ...patch } : d));
    const keys = Object.keys(patch) as GuardianEditField[];
    if (keys.some((k) => guardianErrors[k])) {
      setGuardianErrors((e) => {
        const next = { ...e };
        for (const k of keys) delete next[k];
        return next;
      });
    }
  };

  const submitStudent = () => {
    if (saveStudent.isPending) return;
    const errs = validateStudentDraft(student);
    setStudentErrors(errs);
    if (Object.keys(errs).length > 0) {
      haptics.warning();
      return;
    }
    saveStudent.mutate(
      {
        studentId: record.id,
        fullName: student.fullName.trim(),
        phone: student.phone.trim() ? normalizeIndianPhone(student.phone) : null,
        email: orNull(student.email),
        dateOfBirth: orNull(student.dateOfBirth),
        gender: student.gender || null,
        academicInstitute: orNull(student.institute),
        courseName: orNull(student.course),
        academicYear: orNull(student.academicYear),
        admissionNumber: orNull(student.admissionNumber),
      },
      {
        onSuccess: (res) => {
          if (res.changed.length === 0) notify.info(t("staffStudents.edit.noChanges"));
          else notify.success(t("warden.studentDetail.saved"), record.full_name);
        },
        onError: () => haptics.error(),
      },
    );
  };

  const sendGuardian = () => {
    if (!guardian || !primary?.guardian || saveGuardian.isPending) return;
    saveGuardian.mutate(
      {
        studentId: record.id,
        guardianId: primary.guardian.id,
        fullName: guardian.fullName.trim(),
        phone: normalizeIndianPhone(guardian.phone),
        email: orNull(guardian.email),
        occupation: orNull(guardian.occupation),
        address: guardianAddressPayload(guardian),
        relationship: orNull(guardian.relationship),
      },
      {
        onSuccess: (res) => {
          setPhoneConfirmOpen(false);
          if (res.warnings.includes("PORTAL_LOGIN_PHONE_UNCHANGED")) {
            notify.info(t("staffStudents.edit.loginPhoneUnchanged"));
          }
          if (res.changed.length === 0) notify.info(t("staffStudents.edit.noChanges"));
          else notify.success(t("staffStudents.edit.guardianSaved"), guardian.fullName.trim());
        },
        onError: () => {
          setPhoneConfirmOpen(false);
          haptics.error();
        },
      },
    );
  };

  const submitGuardian = () => {
    if (!guardian || !primary?.guardian) return;
    const errs = validateGuardianDraft(guardian);
    setGuardianErrors(errs);
    if (Object.keys(errs).length > 0) {
      haptics.warning();
      return;
    }
    const phoneChanged = normalizeIndianPhone(guardian.phone) !== normalizeIndianPhone(primary.guardian.phone);
    if (phoneChanged) {
      haptics.warning();
      setPhoneConfirmOpen(true);
      return;
    }
    sendGuardian();
  };

  const guardianLinked = !!primary?.guardian?.profile_id;
  const guardianScopeBlocked = saveGuardian.isError && errorCode(saveGuardian.error) === "GUARDIAN_SCOPE_FORBIDDEN";
  const err = (key: string | undefined) => (key ? t(key) : null);

  return (
    <>
      {header}
      <ScreenView>
        <KeyboardAwareScroll
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: formBottomPadding, gap: 16 }}
        >
          {perms.canEdit ? (
            <View className="gap-2">
              <SectionHeader title={t("staffStudents.edit.studentSection")} subtitle={record.full_name} />
              <Card className="gap-4">
                <KeyboardAwareTextField
                  label={t("warden.studentDetail.fullName")}
                  value={student.fullName}
                  onChangeText={(v) => patchStudent({ fullName: v })}
                  errorMessage={err(studentErrors.fullName)}
                  maxLength={120}
                  autoCapitalize="words"
                  isRequired
                />
                <KeyboardAwareTextField
                  label={t("staffStudents.edit.admissionNumber")}
                  description={t("staffStudents.edit.admissionHint")}
                  value={student.admissionNumber}
                  onChangeText={(v) => patchStudent({ admissionNumber: v })}
                  errorMessage={err(studentErrors.admissionNumber)}
                  maxLength={40}
                  autoCapitalize="characters"
                />
                <KeyboardAwareTextField
                  label={t("warden.studentDetail.phone")}
                  isRequired
                  description={t("staffStudents.edit.phoneHint")}
                  value={student.phone}
                  onChangeText={(v) => patchStudent({ phone: v })}
                  errorMessage={err(studentErrors.phone)}
                  keyboardType="phone-pad"
                  maxLength={16}
                />
                <KeyboardAwareTextField
                  label={t("warden.studentDetail.email")}
                  value={student.email}
                  onChangeText={(v) => patchStudent({ email: v })}
                  errorMessage={err(studentErrors.email)}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  maxLength={255}
                />
                <DateField
                  label={t("warden.studentDetail.dateOfBirth")}
                  value={student.dateOfBirth}
                  onChange={(v) => patchStudent({ dateOfBirth: v })}
                  maximumDate={day.today}
                  errorMessage={err(studentErrors.dateOfBirth)}
                />
                <View className="gap-2">
                  <Text variant="subhead" className="font-semibold">
                    {t("warden.studentDetail.gender")}
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    <ChoiceChip
                      label={t("staffStudents.gender.unset")}
                      isSelected={student.gender === ""}
                      onPress={() => patchStudent({ gender: "" })}
                    />
                    {GENDERS.map((g) => (
                      <ChoiceChip
                        key={g}
                        label={t(`staffStudents.gender.${g}`)}
                        isSelected={student.gender === g}
                        onPress={() => patchStudent({ gender: g })}
                      />
                    ))}
                  </View>
                </View>
                <KeyboardAwareTextField
                  label={t("warden.studentDetail.institute")}
                  value={student.institute}
                  onChangeText={(v) => patchStudent({ institute: v })}
                  errorMessage={err(studentErrors.institute)}
                  maxLength={160}
                />
                <KeyboardAwareTextField
                  label={t("warden.studentDetail.course")}
                  value={student.course}
                  onChangeText={(v) => patchStudent({ course: v })}
                  errorMessage={err(studentErrors.course)}
                  maxLength={160}
                />
                <KeyboardAwareTextField
                  label={t("warden.studentDetail.academicYear")}
                  value={student.academicYear}
                  onChangeText={(v) => patchStudent({ academicYear: v })}
                  errorMessage={err(studentErrors.academicYear)}
                  maxLength={40}
                />
                {saveStudent.isError ? (
                  <Banner tone="danger" title={t("staffStudents.edit.failed")} description={studentActionError(t, saveStudent.error)} />
                ) : null}
                <Button
                  label={t("staffStudents.edit.saveStudent")}
                  icon={Save}
                  size="lg"
                  isFullWidth
                  haptic="impact"
                  isLoading={saveStudent.isPending}
                  isDisabled={saveStudent.isPending}
                  onPress={submitStudent}
                />
              </Card>
            </View>
          ) : null}

          {perms.canEditGuardian ? (
            <View className="gap-2">
              <SectionHeader
                title={t("staffStudents.edit.guardianSection")}
                subtitle={guardianLinked ? t("staffStudents.guardians.portalOn") : t("staffStudents.guardians.portalOff")}
              />
              {guardians.isLoading ? (
                <SkeletonCard lines={4} />
              ) : guardians.isError ? (
                <Card padded={false}>
                  <EmptyState
                    icon={CircleAlert}
                    tone="danger"
                    title={t("staffStudents.detail.sectionError")}
                    action={{ label: t("common.retry"), onPress: () => void guardians.refetch() }}
                    isCompact
                  />
                </Card>
              ) : !guardian ? (
                <Card padded={false}>
                  <EmptyState icon={UserRound} title={t("staffStudents.guardians.empty")} isCompact />
                </Card>
              ) : (
                <Card className="gap-4">
                  <KeyboardAwareTextField
                    label={t("staffStudents.edit.guardianName")}
                    value={guardian.fullName}
                    onChangeText={(v) => patchGuardian({ fullName: v })}
                    errorMessage={err(guardianErrors.fullName)}
                    maxLength={80}
                    autoCapitalize="words"
                    isRequired
                  />
                  <KeyboardAwareTextField
                    label={t("staffStudents.edit.relationship")}
                    value={guardian.relationship}
                    onChangeText={(v) => patchGuardian({ relationship: v })}
                    errorMessage={err(guardianErrors.relationship)}
                    maxLength={60}
                    autoCapitalize="words"
                    isRequired
                  />
                  <KeyboardAwareTextField
                    label={t("warden.studentDetail.phone")}
                    description={
                      guardianLinked ? t("staffStudents.edit.guardianPhoneLinked") : t("staffStudents.edit.guardianPhoneUnlinked")
                    }
                    value={guardian.phone}
                    onChangeText={(v) => patchGuardian({ phone: v })}
                    errorMessage={err(guardianErrors.phone)}
                    keyboardType="phone-pad"
                    maxLength={16}
                    isRequired
                  />
                  <KeyboardAwareTextField
                    label={t("warden.studentDetail.email")}
                    value={guardian.email}
                    onChangeText={(v) => patchGuardian({ email: v })}
                    errorMessage={err(guardianErrors.email)}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    maxLength={255}
                  />
                  <KeyboardAwareTextField
                    label={t("staffStudents.edit.occupation")}
                    value={guardian.occupation}
                    onChangeText={(v) => patchGuardian({ occupation: v })}
                    errorMessage={err(guardianErrors.occupation)}
                    maxLength={120}
                  />
                  <KeyboardAwareTextField
                    label={t("staffStudents.edit.addressLine")}
                    value={guardian.line1}
                    onChangeText={(v) => patchGuardian({ line1: v })}
                    errorMessage={err(guardianErrors.line1)}
                    maxLength={200}
                  />
                  <View className="flex-row gap-3">
                    <View className="flex-1">
                      <KeyboardAwareTextField
                        label={t("staffStudents.edit.city")}
                        value={guardian.city}
                        onChangeText={(v) => patchGuardian({ city: v })}
                        errorMessage={err(guardianErrors.city)}
                        maxLength={80}
                      />
                    </View>
                    <View className="flex-1">
                      <KeyboardAwareTextField
                        label={t("staffStudents.edit.state")}
                        value={guardian.state}
                        onChangeText={(v) => patchGuardian({ state: v })}
                        errorMessage={err(guardianErrors.state)}
                        maxLength={80}
                      />
                    </View>
                  </View>
                  <KeyboardAwareTextField
                    label={t("staffStudents.edit.pincode")}
                    value={guardian.pincode}
                    onChangeText={(v) => patchGuardian({ pincode: v.replace(/\D/g, "") })}
                    errorMessage={err(guardianErrors.pincode)}
                    keyboardType="number-pad"
                    maxLength={6}
                  />
                  {saveGuardian.isError ? (
                    <Banner
                      tone="danger"
                      title={t("staffStudents.edit.guardianFailed")}
                      description={studentActionError(t, saveGuardian.error)}
                      action={guardianScopeBlocked ? { label: t("shell.continueOnWeb"), onPress: openWeb } : undefined}
                    />
                  ) : null}
                  <Button
                    label={t("staffStudents.edit.saveGuardian")}
                    icon={Save}
                    size="lg"
                    isFullWidth
                    haptic="impact"
                    isLoading={saveGuardian.isPending}
                    isDisabled={saveGuardian.isPending}
                    onPress={submitGuardian}
                  />
                </Card>
              )}
            </View>
          ) : null}
        </KeyboardAwareScroll>
      </ScreenView>

      <Sheet
        isOpen={isPhoneConfirmOpen}
        onOpenChange={(open) => {
          if (!open && saveGuardian.isPending) return;
          setPhoneConfirmOpen(open);
        }}
        title={t("staffStudents.edit.phoneConfirmTitle")}
      >
        <View className="gap-4 pb-2">
          <Banner
            tone={guardianLinked ? "info" : "warning"}
            icon={TriangleAlert}
            description={guardianLinked ? t("staffStudents.edit.phoneConfirmLinked") : t("staffStudents.edit.phoneConfirmUnlinked")}
          />
          {guardian ? (
            <Text variant="subhead" className="text-center font-semibold">
              {normalizeIndianPhone(guardian.phone)}
            </Text>
          ) : null}
          <Button
            label={t("staffStudents.edit.phoneConfirm")}
            size="lg"
            isFullWidth
            haptic="impact"
            isLoading={saveGuardian.isPending}
            isDisabled={saveGuardian.isPending}
            onPress={sendGuardian}
          />
          <Button
            label={t("common.cancel")}
            variant="ghost"
            isFullWidth
            isDisabled={saveGuardian.isPending}
            onPress={() => setPhoneConfirmOpen(false)}
          />
        </View>
      </Sheet>
    </>
  );
}
