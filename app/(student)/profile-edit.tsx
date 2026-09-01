/**
 * Student profile edit — HeroUI Native fields, calendar DOB, academic-year select.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Card,
  Description,
  Dialog,
  FieldError,
  Input,
  Label,
  RadioGroup,
  Select,
  Spinner,
  TextField,
  Typography,
} from "heroui-native";
import { ChevronLeft } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
} from "react-native";

import { DateCalendar } from "@/components/student/DateCalendar";
import { BlurredDialogOverlay } from "@/components/ui/BlurredOverlays";
import { useKeyboardFieldScroll } from "@/hooks/use-keyboard-field-scroll";
import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import { goBackOrReplace } from "@/lib/navigation";
import { phoneLooksValid, toE164Phone } from "@/lib/phone";
import {
  isAcademicYear,
  mergeAcademicYearOptions,
  parseIsoDate,
  validateDob,
} from "@/lib/student-profile-dates";
import { useStudentSelf } from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";
import { fontDisplay } from "@/theme/fonts";
import { useThemeColors } from "@/theme/use-theme-colors";

type Fields = {
  fullName: string;
  phone: string;
  email: string;
  gender: string;
  dob: string;
  institute: string;
  course: string;
  academicYear: string;
};

const empty: Fields = {
  fullName: "",
  phone: "",
  email: "",
  gender: "",
  dob: "",
  institute: "",
  course: "",
  academicYear: "",
};

function emailLooksValid(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export default function StudentProfileEditScreen() {
  const { t, i18n } = useTranslation();
  const colors = useThemeColors();
  const queryClient = useQueryClient();
  const tabBarInset = useStudentTabBarInset();
  const kb = useKeyboardFieldScroll();
  const student = useStudentSelf();
  const locale = i18n.language === "hi" ? "hi-IN" : "en-IN";

  const nameRef = useRef<View>(null);
  const phoneRef = useRef<View>(null);
  const emailRef = useRef<View>(null);
  const instituteRef = useRef<View>(null);
  const courseRef = useRef<View>(null);

  const [form, setForm] = useState(empty);
  const [submitted, setSubmitted] = useState(false);
  const [dobOpen, setDobOpen] = useState(false);
  const set = (key: keyof Fields) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    const s = student.data;
    if (!s) return;
    setForm({
      fullName: s.full_name ?? "",
      phone: s.phone ?? "",
      email: s.email ?? "",
      gender: s.gender ?? "",
      dob: s.date_of_birth ?? "",
      institute: s.academic_institute ?? "",
      course: s.course_name ?? "",
      academicYear: s.academic_year ?? "",
    });
  }, [student.data]);

  const yearOptions = useMemo(
    () => mergeAcademicYearOptions(form.academicYear),
    [form.academicYear],
  );
  const selectedYear = yearOptions.find(
    (option) => option.value === form.academicYear.trim(),
  );

  const nameError =
    submitted && form.fullName.trim().length < 2
      ? t("student.profileNameMin")
      : null;
  const phoneError =
    submitted && form.phone.trim() && !phoneLooksValid(form.phone)
      ? t("student.profilePhoneInvalid")
      : null;
  const emailError =
    submitted && form.email.trim() && !emailLooksValid(form.email)
      ? t("student.profileEmailInvalid")
      : null;
  const dobErrorKey =
    submitted && form.dob.trim() ? validateDob(form.dob) : null;
  const dobError = dobErrorKey
    ? t(
        dobErrorKey === "future"
          ? "student.profileDobFuture"
          : dobErrorKey === "tooYoung"
            ? "student.profileDobTooYoung"
            : dobErrorKey === "tooOld"
              ? "student.profileDobTooOld"
              : "student.profileDobInvalid",
      )
    : null;
  const yearError =
    submitted && form.academicYear.trim() && !isAcademicYear(form.academicYear)
      ? t("student.profileAcademicYearInvalid")
      : null;

  const dobLabel = useMemo(() => {
    const parsed = parseIsoDate(form.dob);
    if (!parsed) return t("student.profileDobPlaceholder");
    return new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(parsed);
  }, [form.dob, locale, t]);

  const save = useMutation({
    mutationFn: async () => {
      setSubmitted(true);
      const s = student.data;
      if (!s) throw new Error(t("student.profileEditMissing"));
      if (form.fullName.trim().length < 2)
        throw new Error(t("student.profileNameMin"));
      if (form.phone.trim() && !phoneLooksValid(form.phone)) {
        throw new Error(t("student.profilePhoneInvalid"));
      }
      if (form.email.trim() && !emailLooksValid(form.email)) {
        throw new Error(t("student.profileEmailInvalid"));
      }
      if (form.dob.trim()) {
        const dobIssue = validateDob(form.dob);
        if (dobIssue === "future")
          throw new Error(t("student.profileDobFuture"));
        if (dobIssue === "tooYoung")
          throw new Error(t("student.profileDobTooYoung"));
        if (dobIssue === "tooOld")
          throw new Error(t("student.profileDobTooOld"));
        if (dobIssue) throw new Error(t("student.profileDobInvalid"));
      }
      if (form.academicYear.trim() && !isAcademicYear(form.academicYear)) {
        throw new Error(t("student.profileAcademicYearInvalid"));
      }

      const payload = {
        full_name: form.fullName.trim(),
        phone: form.phone.trim() ? toE164Phone(form.phone) : null,
        email: form.email.trim() || null,
        gender: form.gender || null,
        date_of_birth: form.dob.trim() || null,
        academic_institute: form.institute.trim() || null,
        course_name: form.course.trim() || null,
        academic_year: form.academicYear.trim() || null,
      };

      const { error } = await supabase
        .from("students")
        .update(payload)
        .eq("id", s.id);
      if (error) throw new Error(error.message);

      const { data: auth } = await supabase.auth.getUser();
      const profileId = auth.user?.id;
      if (profileId) {
        const { error: profileError } = await supabase
          .from("profiles")
          .update({
            full_name: payload.full_name,
            phone: payload.phone,
            email: payload.email,
            gender: payload.gender,
            date_of_birth: payload.date_of_birth,
          })
          .eq("id", profileId);
        if (profileError) {
          console.warn(
            "[student profile-edit] profile sync:",
            profileError.message,
          );
        }
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["student-self"] });
      goBackOrReplace("/(student)/profile");
    },
    onError: (error) => {
      // Field errors already render inline; keep a fallback for network failures.
      if (
        error instanceof Error &&
        (error.message === t("student.profileNameMin") ||
          error.message === t("student.profilePhoneInvalid") ||
          error.message === t("student.profileEmailInvalid") ||
          error.message === t("student.profileDobInvalid") ||
          error.message === t("student.profileDobFuture") ||
          error.message === t("student.profileDobTooYoung") ||
          error.message === t("student.profileDobTooOld") ||
          error.message === t("student.profileAcademicYearInvalid") ||
          error.message === t("student.profileEditMissing"))
      ) {
        return;
      }
      Alert.alert(
        t("common.error"),
        error instanceof Error ? error.message : t("common.errorGeneric"),
      );
    },
  });

  return (
    <View className="flex-1 bg-background">
      <View className="flex-row items-center gap-1 border-b border-border px-2 pb-2 pt-1">
        <Button
          isIconOnly
          variant="ghost"
          size="md"
          onPress={() => goBackOrReplace("/(student)/profile")}
          accessibilityLabel={t("common.back")}
        >
          <ChevronLeft size={24} color={colors.foreground} strokeWidth={2} />
        </Button>
        <Typography
          type="h3"
          className="flex-1"
          style={{ fontFamily: fontDisplay }}
          numberOfLines={1}
        >
          {t("student.profileEdit")}
        </Typography>
      </View>

      {student.isLoading ? (
        <View className="flex-1 items-center justify-center">
          <Spinner size="lg" />
        </View>
      ) : (
        <KeyboardAvoidingView
          className="flex-1"
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            ref={kb.scrollRef}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            automaticallyAdjustKeyboardInsets
            onScroll={(event) => kb.onScroll(event.nativeEvent.contentOffset.y)}
            scrollEventThrottle={16}
            contentContainerStyle={{
              padding: 16,
              paddingBottom: tabBarInset + kb.keyboardHeight + 24,
            }}
            showsVerticalScrollIndicator={false}
          >
            <Card>
              <Card.Body className="gap-4">
                <View ref={nameRef} collapsable={false}>
                  <TextField isRequired isInvalid={Boolean(nameError)}>
                    <Label>{t("student.profileFullName")}</Label>
                    <Input
                      value={form.fullName}
                      onChangeText={set("fullName")}
                      autoCapitalize="words"
                      onFocus={() => kb.onFieldFocus(nameRef)}
                    />
                    <FieldError>{nameError}</FieldError>
                  </TextField>
                </View>

                <View ref={phoneRef} collapsable={false}>
                  <TextField isInvalid={Boolean(phoneError)}>
                    <Label>{t("student.profilePhone")}</Label>
                    <Input
                      value={form.phone}
                      onChangeText={set("phone")}
                      keyboardType="phone-pad"
                      onFocus={() => kb.onFieldFocus(phoneRef)}
                    />
                    <FieldError>{phoneError}</FieldError>
                  </TextField>
                </View>

                <View ref={emailRef} collapsable={false}>
                  <TextField isInvalid={Boolean(emailError)}>
                    <Label>{t("student.profileEmail")}</Label>
                    <Input
                      value={form.email}
                      onChangeText={set("email")}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      onFocus={() => kb.onFieldFocus(emailRef)}
                    />
                    <FieldError>{emailError}</FieldError>
                  </TextField>
                </View>

                <View className="gap-2">
                  <Label>{t("student.profileGender")}</Label>
                  <RadioGroup
                    value={form.gender || undefined}
                    onValueChange={set("gender")}
                    className="gap-1"
                  >
                    <RadioGroup.Item value="MALE">
                      {t("student.profileGenderMale")}
                    </RadioGroup.Item>
                    <RadioGroup.Item value="FEMALE">
                      {t("student.profileGenderFemale")}
                    </RadioGroup.Item>
                    <RadioGroup.Item value="OTHER">
                      {t("student.profileGenderOther")}
                    </RadioGroup.Item>
                  </RadioGroup>
                </View>

                <View className="gap-1.5">
                  <Label>{t("student.profileDob")}</Label>
                  <Dialog
                    isOpen={dobOpen}
                    onOpenChange={(open) => {
                      if (open) Keyboard.dismiss();
                      setDobOpen(open);
                    }}
                  >
                    <Dialog.Trigger asChild>
                      <Button variant="secondary" className="w-full">
                        {dobLabel}
                      </Button>
                    </Dialog.Trigger>
                    <Dialog.Portal>
                      <BlurredDialogOverlay />
                      <Dialog.Content className="w-[92%] max-w-90 gap-4">
                        <Dialog.Close />
                        <Dialog.Title>{t("student.profileDob")}</Dialog.Title>
                        <Dialog.Description>
                          {t("student.profileDobHint")}
                        </Dialog.Description>
                        <DateCalendar
                          value={form.dob}
                          onChange={(iso) => {
                            set("dob")(iso);
                            setDobOpen(false);
                          }}
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          onPress={() => {
                            set("dob")("");
                            setDobOpen(false);
                          }}
                        >
                          {t("student.profileDobClear")}
                        </Button>
                      </Dialog.Content>
                    </Dialog.Portal>
                  </Dialog>
                  <FieldError isInvalid={Boolean(dobError)}>
                    {dobError}
                  </FieldError>
                </View>

                <View ref={instituteRef} collapsable={false}>
                  <TextField>
                    <Label>{t("student.profileInstitute")}</Label>
                    <Input
                      value={form.institute}
                      onChangeText={set("institute")}
                      autoCapitalize="words"
                      onFocus={() => kb.onFieldFocus(instituteRef)}
                    />
                  </TextField>
                </View>

                <View ref={courseRef} collapsable={false}>
                  <TextField>
                    <Label>{t("student.profileCourse")}</Label>
                    <Input
                      value={form.course}
                      onChangeText={set("course")}
                      autoCapitalize="words"
                      onFocus={() => kb.onFieldFocus(courseRef)}
                    />
                  </TextField>
                </View>

                <View className="gap-1.5">
                  <Label>{t("student.profileAcademicYear")}</Label>
                  <Select
                    presentation="dialog"
                    value={selectedYear}
                    onOpenChange={(open) => {
                      if (open) Keyboard.dismiss();
                    }}
                    onValueChange={(option) => {
                      if (!option || Array.isArray(option)) return;
                      set("academicYear")(option.value);
                    }}
                  >
                    <Select.Trigger className="w-full">
                      <Select.Value
                        placeholder={t(
                          "student.profileAcademicYearPlaceholder",
                        )}
                      />
                      <Select.TriggerIndicator />
                    </Select.Trigger>
                    <Select.Portal>
                      <Select.Overlay className="bg-default-soft" />
                      <Select.Content presentation="dialog">
                        <Select.Close />
                        <Select.ListLabel>
                          {t("student.profileAcademicYear")}
                        </Select.ListLabel>
                        {yearOptions.map((option) => (
                          <Select.Item
                            key={option.value}
                            value={option.value}
                            label={option.label}
                          />
                        ))}
                      </Select.Content>
                    </Select.Portal>
                  </Select>
                  <Description>
                    {t("student.profileAcademicYearHint")}
                  </Description>
                  <FieldError isInvalid={Boolean(yearError)}>
                    {yearError}
                  </FieldError>
                </View>
              </Card.Body>
            </Card>

            <Button
              className="mt-4 w-full"
              onPress={() => save.mutate()}
              isDisabled={save.isPending || !student.data}
            >
              {save.isPending ? <Spinner size="sm" /> : null}
              <Button.Label>{t("student.profileSave")}</Button.Label>
            </Button>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}
