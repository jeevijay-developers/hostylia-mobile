/**
 * Publish a menu into an empty meal slot, or edit a published one (web
 * MenuFormSheet): meal (a meal already planned that day is offered disabled),
 * the day (edit only; a new menu is for the selected day), the meal's serve
 * time, an optional title (the day's "special", ≤ 120) and the items, one per
 * line, in serving order. Validation is the shared `messMenuFormSchema`.
 * Mounted fresh per open (`key`), so fields always start from the menu.
 */
import { CircleCheck, Save, Send } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import {
  Banner,
  Button,
  cx,
  DateField,
  haptics,
  IconWell,
  Sheet,
  SheetScrollView,
  Text,
  TextInputField,
  TimeField,
  useNotify,
} from "@/design";
import { mealVisual } from "@/features/mess/model";
import { useFormatters } from "@/lib/format";
import { MESS_MENU_TITLE_MAX } from "@/schemas/mess";

import { MEAL_SLOTS, itemsToText, messErrorKey, parseItems, toMealValue, type MealValue, type StaffMenu } from "../model";
import { MenuFormError, useSaveMenu } from "../mutations";

export type MenuFormMode =
  | { kind: "create"; date: string; meal: MealValue; takenMeals: ReadonlySet<string> }
  | { kind: "edit"; menu: StaffMenu };

type Field = "meal" | "title" | "menuDate" | "items" | "serveTime";

export function MenuFormSheet({
  isOpen,
  onOpenChange,
  mode,
  scope,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  mode: MenuFormMode;
  scope: { tenantId: string | null; propertyId: string | null; userId: string | null };
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const fmt = useFormatters("UTC");
  const save = useSaveMenu(scope);
  const editMenu = mode.kind === "edit" ? mode.menu : null;
  const isEdit = editMenu !== null;

  const [meal, setMeal] = useState<MealValue>(editMenu ? toMealValue(editMenu.meal) : mode.kind === "create" ? mode.meal : "BREAKFAST");
  const [menuDate, setMenuDate] = useState(editMenu ? editMenu.menu_date : mode.kind === "create" ? mode.date : "");
  const [title, setTitle] = useState(editMenu?.title ?? "");
  const [serveTime, setServeTime] = useState(editMenu?.serve_time?.slice(0, 5) ?? "");
  const [items, setItems] = useState(() => itemsToText(editMenu?.mess_menu_items));
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const mealOptions: MealValue[] = meal === "OTHER" ? [...MEAL_SLOTS, "OTHER"] : [...MEAL_SLOTS];
  const takenMeals = mode.kind === "create" ? mode.takenMeals : new Set<string>();
  const itemCount = parseItems(items).length;
  const isBusy = save.isPending;
  const mealLabel = t(`mess.meal.${mealVisual(meal).key}`);

  const clear = (field: Field) => {
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    if (formError) setFormError(null);
  };

  const close = () => {
    if (!isBusy) onOpenChange(false);
  };

  const submit = () => {
    if (isBusy) return;
    setFormError(null);
    const input = { meal, title, menuDate, items, serveTime };
    save.mutate(editMenu ? { kind: "edit", menu: editMenu, input } : { kind: "create", input }, {
      onSuccess: (result) => {
        if (result === "partial") {
          notify.warning(t("staffMess.form.partialTitle"), t("staffMess.form.partialBody"));
        } else {
          notify.success(isEdit ? t("staffMess.form.updated") : t("staffMess.form.published"));
        }
        onOpenChange(false);
      },
      onError: (e) => {
        haptics.error();
        if (e instanceof MenuFormError) {
          setErrors(e.fieldErrors);
          return;
        }
        setFormError(t(messErrorKey(e, isEdit ? "staffMess.errors.updateFailed" : "staffMess.errors.publishFailed")));
      },
    });
  };

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={isEdit ? t("staffMess.form.editTitle") : t("staffMess.form.createTitle")}
      description={
        isEdit
          ? t("staffMess.form.editBody")
          : t("staffMess.form.createBody", { date: fmt.weekdayDayMonth(`${menuDate}T12:00:00Z`) })
      }
      hasCloseButton={!isBusy}
      snapPoints={["92%"]}
      // Pinned under the scrolling fields so Publish / Save is always on
      // screen (it used to be the last child of the scroll view and could end
      // up below the sheet's bottom edge, QA issue 07).
      footer={
        <>
          {formError ? <Banner tone="danger" description={formError} /> : null}
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Button label={t("common.cancel")} variant="secondary" isFullWidth isDisabled={isBusy} onPress={close} />
            </View>
            <View className="flex-1">
              <Button
                label={isEdit ? t("staffMess.form.save") : t("staffMess.form.publish")}
                icon={isEdit ? Save : Send}
                isFullWidth
                haptic="impact"
                isLoading={isBusy}
                // Enabled with no items too: the tap shows "Add at least one
                // item" on the field instead of a silent disabled button.
                isDisabled={isBusy}
                onPress={submit}
              />
            </View>
          </View>
        </>
      }
    >
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        <View className="gap-2">
          <Text variant="subhead" className="font-semibold">
            {t("staffMess.form.meal")}
          </Text>
          <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("staffMess.form.meal")}>
            {mealOptions.map((m) => {
              const visual = mealVisual(m);
              const isTaken = takenMeals.has(m);
              const isOn = meal === m;
              const label = t(`mess.meal.${visual.key}`);
              return (
                <Pressable
                  key={m}
                  disabled={isTaken || isBusy}
                  onPress={() => {
                    haptics.selection();
                    setMeal(m);
                    clear("meal");
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isOn, disabled: isTaken }}
                  accessibilityLabel={isTaken ? t("staffMess.form.mealTakenA11y", { meal: label }) : label}
                  className={cx(
                    "flex-row items-center gap-2.5 rounded-xl border p-2 active:opacity-70",
                    isOn ? "border-primary bg-tone-brand-bg" : "border-border bg-card",
                    isTaken && "opacity-50",
                  )}
                  style={{ minHeight: 52, width: "48%", borderCurve: "continuous" }}
                >
                  <IconWell icon={isOn ? CircleCheck : visual.icon} tone={isOn ? "brand" : visual.tone} size={32} />
                  <View className="min-w-0 flex-1">
                    <Text variant="subhead" className="font-semibold" numberOfLines={1}>
                      {label}
                    </Text>
                    {isTaken ? (
                      <Text variant="caption1" color="muted" numberOfLines={1}>
                        {t("staffMess.form.mealTaken")}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
          {errors.meal ? (
            <Text variant="footnote" className="text-tone-danger" accessibilityRole="alert">
              {t(errors.meal)}
            </Text>
          ) : null}
        </View>

        {isEdit ? (
          <DateField
            label={t("staffMess.form.date")}
            value={menuDate}
            onChange={(v) => {
              setMenuDate(v);
              clear("menuDate");
            }}
            errorMessage={errors.menuDate ? t(errors.menuDate) : null}
            isDisabled={isBusy}
          />
        ) : null}

        <TimeField
          label={t("staffMess.form.serveTime", { meal: mealLabel })}
          description={t("staffMess.form.serveTimeHint")}
          value={serveTime}
          onChange={(v) => {
            setServeTime(v);
            clear("serveTime");
          }}
          isClearable
          errorMessage={errors.serveTime ? t(errors.serveTime) : null}
          isDisabled={isBusy}
        />

        <TextInputField
          label={t("staffMess.form.title")}
          description={t("staffMess.form.titleHint")}
          placeholder={t("staffMess.form.titlePlaceholder")}
          value={title}
          onChangeText={(v) => {
            setTitle(v);
            clear("title");
          }}
          maxLength={MESS_MENU_TITLE_MAX}
          errorMessage={errors.title ? t(errors.title) : null}
          isDisabled={isBusy}
        />

        <TextInputField
          label={t("staffMess.form.items")}
          description={t("staffMess.form.itemsHint", { count: itemCount })}
          placeholder={t("staffMess.form.itemsPlaceholder")}
          value={items}
          onChangeText={(v) => {
            setItems(v);
            clear("items");
          }}
          multiline
          minLines={6}
          textAlignVertical="top"
          errorMessage={errors.items ? t(errors.items) : null}
          isRequired
          isDisabled={isBusy}
        />

      </SheetScrollView>
    </Sheet>
  );
}
