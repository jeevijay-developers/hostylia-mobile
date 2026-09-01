/**
 * Student Mess — today's PUBLISHED menus + star-rating feedback.
 * HeroUI Card / Button / TextField / Chip / Alert / Spinner.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  Chip,
  Input,
  Label,
  Spinner,
  TextField,
  Typography,
} from "heroui-native";
import { Star } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { StudentScreenHeader } from "@/components/student/StudentScreenHeader";
import { StudentListScreenSkeleton } from "@/components/student/StudentSkeletons";
import {
  KeyboardAwareField,
  KeyboardAwareScroll,
} from "@/components/ui/KeyboardAwareScroll";
import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import {
  useStudentSelf,
  useMessMenusToday,
  useMyMessFeedback,
  useKycComplete,
} from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";
import { useThemeColors } from "@/theme/use-theme-colors";

function StarRating({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const colors = useThemeColors();
  return (
    <View className="flex-row gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable
          key={n}
          accessibilityRole="button"
          accessibilityLabel={`${n} star`}
          onPress={() => onChange(n)}
        >
          <Star
            size={24}
            color={n <= value ? colors.warning : colors.border}
            fill={n <= value ? colors.warning : "transparent"}
            strokeWidth={1.8}
          />
        </Pressable>
      ))}
    </View>
  );
}

interface MenuItem {
  item_name: string;
  display_order: number | null;
}

interface MessMenu {
  id: string;
  meal: string;
  title: string | null;
  status: string;
  mess_menu_items: MenuItem[];
}

interface MenuCardProps {
  menu: MessMenu;
  submittedRating: number | undefined;
  student: { id: string; tenant_id: string; property_id: string } | null | undefined;
  kycComplete: boolean;
  onSubmitted: () => void;
}

function MenuCard({ menu, submittedRating, student, kycComplete, onSubmitted }: MenuCardProps) {
  const { t } = useTranslation();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");

  const submit = useMutation({
    mutationFn: async () => {
      if (!student) throw new Error("Student profile missing");
      const { error } = await supabase.from("mess_feedback").insert({
        tenant_id: student.tenant_id,
        property_id: student.property_id,
        mess_menu_id: menu.id,
        student_id: student.id,
        rating,
        comment: comment.trim() || null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      setComment("");
      onSubmitted();
    },
  });

  const items = (menu.mess_menu_items ?? [])
    .slice()
    .sort((a, b) => (a.display_order ?? 99) - (b.display_order ?? 99));

  return (
    <Card className="mx-4 mb-4 overflow-hidden">
      <Card.Header className="flex-row items-center justify-between border-b border-border px-4 pb-3 pt-4">
        <View className="flex-1">
          <Typography type="body-sm" weight="semibold">
            {menu.meal}
            {menu.title ? ` — ${menu.title}` : ""}
          </Typography>
          {items.length > 0 ? (
            <Typography type="body-xs" color="muted" className="mt-1" numberOfLines={2}>
              {items.map((i) => i.item_name).join(", ")}
            </Typography>
          ) : null}
        </View>
        {submittedRating !== undefined ? (
          <Chip size="sm" variant="soft" color="warning">
            <Chip.Label>{t("student.messRated", { rating: submittedRating })}</Chip.Label>
          </Chip>
        ) : null}
      </Card.Header>

      {submittedRating === undefined ? (
        <Card.Body className="gap-3 p-4">
          <Typography type="body-xs" weight="medium" color="muted">
            {t("student.messRate")}
          </Typography>
          <StarRating value={rating} onChange={setRating} />
          <KeyboardAwareField>
            {({ onFocus }) => (
              <TextField>
                <Label>{t("student.messComment")}</Label>
                <Input
                  value={comment}
                  onChangeText={setComment}
                  onFocus={onFocus}
                  multiline
                  maxLength={500}
                  textAlignVertical="top"
                  className="min-h-16"
                />
              </TextField>
            )}
          </KeyboardAwareField>

          {!kycComplete ? (
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>
                  {t("student.kycBannerTitle")} — {t("student.kycBannerDesc")}
                </Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          {submit.isError ? (
            <Typography type="body-xs" className="text-danger">
              {submit.error instanceof Error ? submit.error.message : "Failed to submit."}
            </Typography>
          ) : null}

          <Button
            onPress={() => submit.mutate()}
            isDisabled={!kycComplete || submit.isPending}
          >
            {submit.isPending ? <Spinner size="sm" /> : null}
            <Button.Label>
              {submit.isPending ? t("student.messSubmitting") : t("student.messSubmitFeedback")}
            </Button.Label>
          </Button>
        </Card.Body>
      ) : null}
    </Card>
  );
}

export default function StudentMessScreen() {
  const { t } = useTranslation();
  const tabBarInset = useStudentTabBarInset();
  const qc = useQueryClient();
  const student = useStudentSelf();
  const s = student.data;
  const studentId = s?.id ?? null;
  const propertyId = s?.property_id ?? null;

  const menus = useMessMenusToday(propertyId);
  const feedbackMap = useMyMessFeedback(studentId);
  const { complete: kycComplete } = useKycComplete(studentId);

  if (student.isLoading || menus.isLoading) {
    return <StudentListScreenSkeleton rows={2} tall />;
  }

  const menuList = menus.data ?? [];

  return (
    <KeyboardAwareScroll
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: tabBarInset }}
      bottomExtra={16}
    >
      <StudentScreenHeader
        title={t("student.messTitle")}
        subtitle={t("student.messDesc")}
      />

      {menuList.length === 0 ? (
        <Card className="mx-4">
          <Card.Body className="items-center p-10">
            <Typography type="body-sm" color="muted" className="text-center">
              {t("student.messEmpty")}
            </Typography>
          </Card.Body>
        </Card>
      ) : (
        menuList.map((m) => (
          <MenuCard
            key={m.id}
            menu={m as MessMenu}
            submittedRating={feedbackMap.data?.get(m.id)}
            student={s ?? null}
            kycComplete={kycComplete}
            onSubmitted={() => {
              void qc.invalidateQueries({ queryKey: ["my-mess-feedback"] });
            }}
          />
        ))
      )}
    </KeyboardAwareScroll>
  );
}
