/**
 * Raise a complaint for the selected child (web ParentRaiseComplaintCard),
 * pushed in the Home tab Stack: `/parent/home/complaint-new[?category=<id>]`.
 *
 * - Needs the link's `can_view_complaints` (module, web) and
 *   `can_create_complaints` (`complaints parent insert`); view-only note
 *   otherwise.
 * - The student form modules: category picker (description, default
 *   priority, target time), title (3–160), description (5–4000, counter),
 *   up to 3 photos ONLY when B14 is deployed (contract §5.2: text-only
 *   otherwise). No priority picker (CMP1): the database sets the priority
 *   from the description, and a raised complaint can't be edited by anyone.
 * - Never anonymous, no block / room / bed (web); `created_by` = the parent,
 *   so the hostel sees who raised it.
 * - Submit: insert, then photos; a failed FIRST photo rolls back through B10
 *   when deployed, else the complaint is kept and photos can be added from
 *   it (contract §5.2). Replaces itself with the new complaint. One submit
 *   at a time (mutation pending lock), no optimistic rows.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { CircleAlert, CircleX, Eye, Info, Send, UserRound } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { TextInput, View } from "react-native";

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
import type { ComplaintCategory } from "@/features/complaints/model";
import type { PickedPhoto } from "@/features/complaints/photos";
import { useComplaintCategories, useCreateComplaint } from "@/features/complaints/queries";
import { ChildContextCaption } from "@/features/parent/ChildContextBar";
import { childFirstName } from "@/features/parent/complaints";
import { ParentScopeGate } from "@/features/parent/ParentScopeGate";
import { useBackendCapability } from "@/lib/backend-capabilities";
import type { ParentChild } from "@/lib/parent";
import { parentStack } from "@/lib/routes";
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

function ParentNewComplaint({ child }: { child: ParentChild }) {
  const { t } = useTranslation();
  const router = useRouter();
  const notify = useNotify();
  const primary = useCSSColor("primary");
  const bottomPadding = useScreenBottomPadding();
  const params = useLocalSearchParams<{ category?: string }>();
  const name = childFirstName(child);
  const media = useBackendCapability("B14");
  const canAttach = media.status === "available";

  const categories = useComplaintCategories(child.property_id);
  const create = useCreateComplaint({
    id: child.student_id,
    tenant_id: child.tenant_id,
    property_id: child.property_id,
    allocation: null,
    author: "guardian",
  });

  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPickerOpen, setPickerOpen] = useState(false);
  const preselected = useRef(false);
  const descriptionRef = useRef<TextInput>(null);

  const list = useMemo(() => categories.data ?? [], [categories.data]);
  const category: ComplaintCategory | null = list.find((c) => c.id === categoryId) ?? null;

  // `?category=` (Help) preselects once the categories load.
  useEffect(() => {
    if (preselected.current || list.length === 0) return;
    preselected.current = true;
    const pick = params.category ? list.find((c) => c.id === params.category) : undefined;
    if (pick) setCategoryId(pick.id);
  }, [list, params.category]);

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
      is_anonymous: false,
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
      { values: parsed.data, photos: canAttach ? photos : [] },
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
            notify.success(t("parentComplaints.form.sentTitle"), t("parentComplaints.form.sentBody", { name }));
          }
          router.replace({ pathname: parentStack.complaintDetail, params: { id: result.id } });
        },
        onError: (e) => {
          haptics.error();
          setSubmitError(complaintErrorMessage(e, t, "complaints.form.errors.submit"));
        },
      },
    );
  }

  let body: ReactNode;
  if (!child.can_create_complaints) {
    body = (
      <Banner tone="neutral" icon={Eye} title={t("complaints.form.viewOnlyTitle")} description={t("parentComplaints.viewOnly")} />
    );
  } else if (categories.isLoading) {
    body = <FormSkeleton />;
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
        <EmptyState
          icon={Info}
          title={t("complaints.form.noCategoriesTitle")}
          description={t("complaints.form.noCategoriesBody")}
          isCompact
        />
      </Card>
    );
  } else {
    const isBusy = create.isPending;
    body = (
      <>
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
              placeholder={t("parentComplaints.form.descriptionPlaceholder", { name })}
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
        {canAttach ? <PhotoPickerField photos={photos} onChange={setPhotos} isDisabled={isBusy} /> : null}
        <View className="flex-row items-start gap-2 px-1">
          <UserRound size={16} color={primary} strokeWidth={2} />
          <Text variant="footnote" color="muted" className="flex-1">
            {t("parentComplaints.form.visibleNote", { name })}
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
        <ChildContextCaption child={child} label={t("parentComplaints.form.for", { name: child.student_name })} />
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

export default function ParentNewComplaintRoute() {
  return (
    <ParentScopeGate requireFlag="can_view_complaints">
      {(child) => <ParentNewComplaint key={child.student_id} child={child} />}
    </ParentScopeGate>
  );
}
