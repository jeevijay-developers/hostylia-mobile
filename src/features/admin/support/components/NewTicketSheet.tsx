/**
 * New support ticket (web CreateTicketDialog): subject (3–200), category
 * (required), priority (default Medium) and description (10–5000), validated
 * with the shared `createSupportTicketSchema`. Errors show after the first
 * submit (web). Every open starts blank. On success the sheet closes and the
 * new ticket opens; on failure the sheet stays open with the error inline.
 */
import { CircleAlert, LifeBuoy } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Banner, Button, ChoiceChip, Sheet, SheetScrollView, Text, TextInputField, useNotify } from "@/design";
import {
  createSupportTicketSchema,
  SUPPORT_DESCRIPTION_MAX,
  SUPPORT_SUBJECT_MAX,
  type SupportTicketCategory,
  type SupportTicketPriority,
} from "@/schemas/support-ticket";

import { SUPPORT_CATEGORIES, SUPPORT_PRIORITIES, supportCategoryVisual, supportPriorityVisual, supportErrorCode } from "../model";
import { useCreateSupportTicket } from "../mutations";

type FieldKey = "subject" | "category" | "description";

function Group({ label, isRequired, error, children }: { label: string; isRequired?: boolean; error?: string; children: ReactNode }) {
  return (
    <View className="gap-2">
      <Text variant="subhead" className="font-semibold" accessibilityRole="header">
        {isRequired ? `${label} *` : label}
      </Text>
      <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={label}>
        {children}
      </View>
      {error ? (
        <Text variant="footnote" color="destructive" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function NewTicketSheet({
  isOpen,
  onOpenChange,
  tenantId,
  userId,
  onCreated,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId: string | null;
  userId: string | null;
  onCreated: (ticketId: string) => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const create = useCreateSupportTicket(userId);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState<SupportTicketCategory | null>(null);
  const [priority, setPriority] = useState<SupportTicketPriority>("MEDIUM");
  const [description, setDescription] = useState("");
  const [isSubmitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSubject("");
    setCategory(null);
    setPriority("MEDIUM");
    setDescription("");
    setSubmitted(false);
    setError(null);
  }, [isOpen]);

  const parsed = createSupportTicketSchema.safeParse({
    tenant_id: tenantId ?? "",
    subject,
    category: category ?? undefined,
    priority,
    description,
  });
  const errors: Partial<Record<FieldKey, string>> = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (key === "subject") errors.subject ??= t(issue.message);
      if (key === "category") errors.category ??= t("support.form.errors.category");
      if (key === "description") errors.description ??= t(issue.message);
    }
  }
  const shown = isSubmitted ? errors : {};
  const isBusy = create.isPending;

  const close = () => {
    if (!isBusy) onOpenChange(false);
  };

  const submit = () => {
    setSubmitted(true);
    setError(null);
    if (!parsed.success || !tenantId) {
      notify.warning(t("support.form.checkFields"));
      return;
    }
    create.mutate(parsed.data, {
      onSuccess: (id) => {
        notify.success(t("support.form.created"), t("support.form.createdBody"));
        onOpenChange(false);
        onCreated(id);
      },
      onError: (e) => {
        const code = supportErrorCode(e);
        setError(t(code === "forbidden" ? "support.errors.forbidden" : "support.form.createFailed"));
      },
    });
  };

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t("support.form.title")}
      description={t("support.form.subtitle")}
      snapPoints={["92%"]}
      hasCloseButton={!isBusy}
      footer={
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button label={t("common.cancel")} variant="secondary" isFullWidth isDisabled={isBusy} onPress={close} />
          </View>
          <View className="flex-1">
            <Button
              label={t("support.form.create")}
              icon={LifeBuoy}
              isFullWidth
              isLoading={isBusy}
              isDisabled={!tenantId}
              haptic="impact"
              onPress={submit}
            />
          </View>
        </View>
      }
    >
      <SheetScrollView contentContainerStyle={{ gap: 20, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
        {error ? <Banner tone="danger" icon={CircleAlert} description={error} /> : null}
        <TextInputField
          label={t("support.form.subject")}
          placeholder={t("support.form.subjectPlaceholder")}
          value={subject}
          onChangeText={setSubject}
          maxLength={SUPPORT_SUBJECT_MAX}
          isRequired
          isDisabled={isBusy}
          errorMessage={shown.subject}
        />
        <Group label={t("support.form.category")} isRequired error={shown.category}>
          {SUPPORT_CATEGORIES.map((c) => (
            <ChoiceChip
              key={c}
              label={t(`support.category.${c}`)}
              icon={supportCategoryVisual(c).icon}
              isSelected={category === c}
              isDisabled={isBusy}
              onPress={() => setCategory(c)}
            />
          ))}
        </Group>
        <Group label={t("support.form.priority")}>
          {SUPPORT_PRIORITIES.map((p) => (
            <ChoiceChip
              key={p}
              label={t(`support.priority.${p}`)}
              icon={supportPriorityVisual(p).icon}
              isSelected={priority === p}
              isDisabled={isBusy}
              onPress={() => setPriority(p)}
            />
          ))}
        </Group>
        <TextInputField
          label={t("support.form.description")}
          placeholder={t("support.form.descriptionPlaceholder")}
          description={t("support.form.descriptionHint")}
          value={description}
          onChangeText={setDescription}
          maxLength={SUPPORT_DESCRIPTION_MAX}
          minLines={5}
          multiline
          isRequired
          isDisabled={isBusy}
          errorMessage={shown.description}
        />
      </SheetScrollView>
    </Sheet>
  );
}
