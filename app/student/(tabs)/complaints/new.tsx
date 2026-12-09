/**
 * New complaint (Phase 2; web NewComplaintCard + submitStudentComplaint),
 * pushed inside the Complaints tab Stack:
 * `/student/complaints/new[?category=<id>][&topic=room-change|mess]`.
 *
 * - Category from the hostel's own list, each with its description, default
 *   priority and target time; `?category=` preselects (Help / Other hint),
 *   `?topic=` picks the matching category or "Other" (plan D2: the Home
 *   room sheet's "Request a room change"; the Mess tab's "Raise a complaint")
 *   and room change also pre-fills the title.
 * - Title (3–160), description (5–4000, counter), up to 3 photos (camera or
 *   library, compressed), "Submit anonymously" (web). No priority picker
 *   (CMP1): the database sets the priority from the description, and a raised
 *   complaint can't be edited by anyone.
 * - Block / room / bed come from the open allocation; without one the
 *   complaint is filed against the property (web note).
 * - Submit: insert, then the photos; when the FIRST photo fails the
 *   complaint is rolled back via B10 so a retry never duplicates it; when
 *   B10 is not deployed the complaint is kept and the student adds the photo
 *   from the complaint (contract §5.2). Opens the new complaint on success.
 * Needs `complaints` edit (web canWrite); otherwise a view-only note.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowRightLeft, CircleAlert, CircleX, Eye, Info, MapPin, Send } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Switch, TextInput, View } from "react-native";

import { KeyboardAwareField, KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import {
  Banner,
  Button,
  Card,
  EmptyState,
  haptics,
  ScreenView,
  SkeletonCard,
  Text,
  TextInputField,
  useNotify,
  useScreenBottomPadding,
} from "@/design";
import {
  CategoryField,
  CategoryPickerSheet,
  complaintErrorMessage,
  PhotoPickerField,
  PriorityAutoNote,
} from "@/features/complaints/components";
import {
  categoryForTopic,
  isComplaintTopic,
  type ComplaintCategory,
  type ComplaintTopic,
} from "@/features/complaints/model";
import type { PickedPhoto } from "@/features/complaints/photos";
import { useComplaintCategories, useCreateComplaint } from "@/features/complaints/queries";
import { useStudentPermissions } from "@/features/permissions/student";
import { StudentKycGate } from "@/features/student/kyc/components";
import { studentStack } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";
import { COMPLAINT_DESCRIPTION_MAX, COMPLAINT_TITLE_MAX, complaintFormSchema } from "@/schemas/complaint";
import { useCSSColor } from "@/theme/use-theme-colors";

type Field = "category_id" | "title" | "description";

function FormSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <SkeletonCard lines={1} />
      <SkeletonCard lines={2} />
      <SkeletonCard lines={4} className="min-h-40" />
    </View>
  );
}

function NewComplaintScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const notify = useNotify();
  const primary = useCSSColor("primary");
  const track = useCSSColor("border");
  const bottomPadding = useScreenBottomPadding();
  const params = useLocalSearchParams<{ category?: string; topic?: string }>();
  const topic: ComplaintTopic | null = isComplaintTopic(params.topic) ? params.topic : null;

  const student = useStudentSelf();
  const s = student.data;
  const permissions = useStudentPermissions();
  const canWrite = !permissions.isLoading && permissions.can("complaints", "edit");
  const categories = useComplaintCategories(s?.property_id);
  const create = useCreateComplaint(
    s
      ? {
          id: s.id,
          tenant_id: s.tenant_id,
          property_id: s.property_id,
          allocation: s.allocation
            ? { block_id: s.allocation.block_id, room_id: s.allocation.room_id, bed_id: s.allocation.bed_id }
            : null,
        }
      : null,
  );

  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [title, setTitle] = useState(() => (topic === "room-change" ? t("complaints.form.roomChangeTitle") : ""));
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [isAnonymous, setAnonymous] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPickerOpen, setPickerOpen] = useState(false);
  const preselected = useRef(false);
  const descriptionRef = useRef<TextInput>(null);

  const list = useMemo(() => categories.data ?? [], [categories.data]);
  const category: ComplaintCategory | null = list.find((c) => c.id === categoryId) ?? null;

  // Preselect once the categories load: ?category= wins, then the topic.
  useEffect(() => {
    if (preselected.current || list.length === 0) return;
    preselected.current = true;
    const byId = params.category ? list.find((c) => c.id === params.category) : undefined;
    const pick = byId ?? (topic ? categoryForTopic(list, topic) : null);
    if (pick) setCategoryId(pick.id);
  }, [list, params.category, topic]);

  function clearError(field: Field) {
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    if (submitError) setSubmitError(null);
  }

  function onSubmit() {
    if (create.isPending) return;
    const parsed = complaintFormSchema.safeParse({
      category_id: categoryId ?? "",
      title,
      description,
      is_anonymous: isAnonymous,
    });
    if (!parsed.success) {
      const next: Partial<Record<Field, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if ((key === "category_id" || key === "title" || key === "description") && !next[key]) {
          next[key] = issue.message;
        }
      }
      setErrors(next);
      haptics.warning();
      return;
    }
    setErrors({});
    setSubmitError(null);
    create.mutate(
      { values: parsed.data, photos },
      {
        onSuccess: (result) => {
          if (result.isPhotoRetryNeeded) {
            haptics.warning();
            notify.warning(t("complaints.form.savedPhotoRetryTitle"), t("complaints.form.savedPhotoRetryBody"));
          } else if (result.failedPhotos > 0) {
            haptics.warning();
            notify.warning(t("complaints.form.partialPhotos", { count: result.failedPhotos }));
          } else {
            haptics.success();
            notify.success(t("complaints.form.sentTitle"), t("complaints.form.sentBody"));
          }
          router.replace({ pathname: studentStack.complaintDetail, params: { id: result.id } });
        },
        onError: (e) => {
          haptics.error();
          setSubmitError(complaintErrorMessage(e, t, "complaints.form.errors.submit"));
        },
      },
    );
  }

  let body: ReactNode;
  if (student.isLoading || permissions.isLoading || (s && categories.isLoading)) {
    body = <FormSkeleton />;
  } else if (!s) {
    body = (
      <EmptyState icon={CircleAlert} title={t("complaints.noRecordTitle")} description={t("student.noStudentRecord")} />
    );
  } else if (!canWrite) {
    body = <Banner tone="neutral" icon={Eye} title={t("complaints.form.viewOnlyTitle")} description={t("complaints.viewOnly")} />;
  } else if (categories.isError) {
    body = (
      <Card>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("complaints.form.categoriesFailed")}
          action={{ label: t("common.retry"), onPress: () => void categories.refetch() }}
          isCompact
        />
      </Card>
    );
  } else if (list.length === 0) {
    body = (
      <Card>
        <EmptyState icon={Info} title={t("complaints.form.noCategoriesTitle")} description={t("complaints.form.noCategoriesBody")} isCompact />
      </Card>
    );
  } else {
    const isBusy = create.isPending;
    body = (
      <>
        {topic === "room-change" ? (
          <Banner
            tone="info"
            icon={ArrowRightLeft}
            title={t("complaints.form.roomChangeBannerTitle")}
            description={t("complaints.form.roomChangeBannerBody")}
          />
        ) : null}
        <CategoryField
          category={category}
          onPress={() => setPickerOpen(true)}
          isDisabled={isBusy}
          errorMessage={errors.category_id ? t(errors.category_id) : null}
        />
        <KeyboardAwareField>
          {({ onFocus }) => (
            <TextInputField
              label={t("complaints.form.titleLabel")}
              placeholder={t("complaints.form.titlePlaceholder")}
              value={title}
              onChangeText={(v) => {
                setTitle(v);
                clearError("title");
              }}
              onFocus={onFocus}
              errorMessage={errors.title ? t(errors.title) : null}
              isRequired
              isDisabled={isBusy}
              maxLength={COMPLAINT_TITLE_MAX}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => descriptionRef.current?.focus()}
            />
          )}
        </KeyboardAwareField>
        <KeyboardAwareField>
          {({ onFocus }) => (
            <TextInputField
              label={t("complaints.form.descriptionLabel")}
              inputRef={descriptionRef}
              description={t("complaints.form.descriptionCounter", {
                count: description.length,
                max: COMPLAINT_DESCRIPTION_MAX,
              })}
              placeholder={t("complaints.form.descriptionPlaceholder")}
              value={description}
              onChangeText={(v) => {
                setDescription(v);
                clearError("description");
              }}
              onFocus={onFocus}
              errorMessage={errors.description ? t(errors.description) : null}
              isRequired
              isDisabled={isBusy}
              maxLength={COMPLAINT_DESCRIPTION_MAX}
              minLines={4}
              multiline
            />
          )}
        </KeyboardAwareField>
        <PriorityAutoNote />
        <PhotoPickerField photos={photos} onChange={setPhotos} isDisabled={isBusy} />
        <Card className="flex-row items-center gap-3 p-4">
          <View className="min-w-0 flex-1 gap-0.5">
            <Text variant="body" className="font-medium">
              {t("complaints.form.anonymous")}
            </Text>
            <Text variant="footnote" color="muted">
              {t("complaints.form.anonymousHint")}
            </Text>
          </View>
          <Switch
            value={isAnonymous}
            onValueChange={(v) => {
              haptics.selection();
              setAnonymous(v);
            }}
            disabled={isBusy}
            trackColor={{ true: primary, false: track }}
            accessibilityLabel={t("complaints.form.anonymous")}
            accessibilityHint={t("complaints.form.anonymousHint")}
          />
        </Card>
        <View className="flex-row items-start gap-2 px-1">
          <MapPin size={16} color={primary} strokeWidth={2} />
          <Text variant="footnote" color="muted" className="flex-1">
            {s.allocation ? t("complaints.form.roomTagged") : t("complaints.form.noAllocation")}
          </Text>
        </View>
        {submitError ? (
          <Banner tone="danger" icon={CircleX} title={t("complaints.form.failed")} description={submitError} />
        ) : null}
        <Button
          label={isBusy ? t("complaints.form.submitting") : t("complaints.form.submit")}
          icon={Send}
          size="lg"
          isFullWidth
          isLoading={isBusy}
          onPress={onSubmit}
        />
      </>
    );
  }

  return (
    <ScreenView>
      <KeyboardAwareScroll contentContainerStyle={{ padding: 16, paddingBottom: bottomPadding, gap: 18 }}>
        {body}
      </KeyboardAwareScroll>
      {list.length > 0 ? (
        <CategoryPickerSheet
          isOpen={isPickerOpen}
          onOpenChange={setPickerOpen}
          categories={list}
          selectedId={categoryId}
          onSelect={(c) => {
            setCategoryId(c.id);
            clearError("category_id");
          }}
        />
      ) : null}
    </ScreenView>
  );
}

/** Web gates complaints until KYC is verified (src/lib/kyc.ts): the screen never mounts. */
export default function NewComplaintRoute() {
  return (
    <StudentKycGate>
      <NewComplaintScreen />
    </StudentKycGate>
  );
}
