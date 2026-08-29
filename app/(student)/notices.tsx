/**
 * Student Notices — full published notice list for the hostel.
 */
import { Button, Card, Spinner, Typography } from "heroui-native";
import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import { NoticeListCard } from "@/components/student/NoticeListCard";
import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import { goBackOrReplace } from "@/lib/navigation";
import { studentTab } from "@/lib/routes";
import {
  usePropertyNotices,
  useStudentSelf,
} from "@/lib/student-queries";
import { fontDisplay } from "@/theme/fonts";
import { useThemeColors } from "@/theme/use-theme-colors";

export default function StudentNoticesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const tabBarInset = useStudentTabBarInset();
  const student = useStudentSelf();
  const propertyId = student.data?.property_id ?? null;
  const notices = usePropertyNotices(propertyId, { limit: 50 });

  return (
    <View className="flex-1 bg-background">
      <View className="flex-row items-center gap-1 border-b border-border px-2 pb-2 pt-1">
        <Button
          isIconOnly
          variant="ghost"
          size="md"
          onPress={() => goBackOrReplace(studentTab.home)}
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
          {t("student.noticesScreenTitle")}
        </Typography>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: tabBarInset }}
        showsVerticalScrollIndicator={false}
      >
        {student.isLoading || notices.isLoading ? (
          <Card>
            <Card.Body className="items-center py-10">
              <Spinner size="lg" color={colors.primary} />
            </Card.Body>
          </Card>
        ) : (
          <NoticeListCard
            notices={notices.data ?? []}
            emptyLabel={t("student.noticesEmpty")}
            onPressNotice={(id) =>
              router.push({
                pathname: "/(student)/notice-detail",
                params: { id },
              })
            }
            previewLines={2}
          />
        )}
      </ScrollView>
    </View>
  );
}
