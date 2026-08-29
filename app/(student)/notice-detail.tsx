/**
 * Student Notice detail — full body for one published notice.
 */
import { Button, Card, Spinner, Typography } from "heroui-native";
import { useLocalSearchParams } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import { goBackOrReplace } from "@/lib/navigation";
import { formatDate, usePropertyNotice } from "@/lib/student-queries";
import { fontDisplay } from "@/theme/fonts";
import { useThemeColors } from "@/theme/use-theme-colors";

export default function StudentNoticeDetailScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const tabBarInset = useStudentTabBarInset();
  const params = useLocalSearchParams<{ id?: string }>();
  const noticeId = typeof params.id === "string" ? params.id : null;
  const notice = usePropertyNotice(noticeId);

  return (
    <View className="flex-1 bg-background">
      <View className="flex-row items-center gap-1 border-b border-border px-2 pb-2 pt-1">
        <Button
          isIconOnly
          variant="ghost"
          size="md"
          onPress={() => goBackOrReplace("/(student)/notices")}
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
          {t("student.noticeDetailTitle")}
        </Typography>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: tabBarInset }}
        showsVerticalScrollIndicator={false}
      >
        {notice.isLoading ? (
          <View className="items-center py-16">
            <Spinner size="lg" color={colors.primary} />
          </View>
        ) : !notice.data ? (
          <Card>
            <Card.Body className="items-center px-4 py-8">
              <Typography type="body-sm" color="muted" className="text-center">
                {t("student.noticeMissing")}
              </Typography>
            </Card.Body>
          </Card>
        ) : (
          <Card>
            <Card.Body className="gap-3 p-5">
              <Typography type="h3" style={{ fontFamily: fontDisplay }}>
                {notice.data.title}
              </Typography>
              {notice.data.created_at ? (
                <Typography type="body-xs" color="muted">
                  {formatDate(notice.data.created_at)}
                </Typography>
              ) : null}
              {notice.data.body ? (
                <Typography type="body-sm" className="leading-6 text-foreground">
                  {notice.data.body}
                </Typography>
              ) : null}
            </Card.Body>
          </Card>
        )}
      </ScrollView>
    </View>
  );
}
