import { Card, Typography } from "heroui-native";
import { Bell, ChevronRight } from "lucide-react-native";
import { Pressable, View } from "react-native";

import { useThemeColors } from "@/theme/use-theme-colors";

export type NoticeListItem = {
  id: string;
  title: string;
  body: string | null;
};

type NoticeListCardProps = {
  notices: NoticeListItem[];
  emptyLabel: string;
  onPressNotice: (id: string) => void;
  previewLines?: number;
};

function NoticeRow({
  notice,
  isLast,
  previewLines,
  onPress,
}: {
  notice: NoticeListItem;
  isLast: boolean;
  previewLines: number;
  onPress: () => void;
}) {
  const colors = useThemeColors();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={notice.title}
      onPress={onPress}
      className={`flex-row items-start gap-3 px-4 py-3.5 active:opacity-80 ${
        isLast ? "" : "border-b border-border"
      }`}
    >
      <View className="mt-0.5 h-8 w-8 items-center justify-center rounded-xl bg-default">
        <Bell size={16} color={colors.primary} strokeWidth={1.8} />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Typography type="body-sm" weight="semibold" numberOfLines={2}>
          {notice.title}
        </Typography>
        {notice.body ? (
          <Typography type="body-xs" color="muted" numberOfLines={previewLines}>
            {notice.body}
          </Typography>
        ) : null}
      </View>
      <ChevronRight
        size={16}
        color={colors.mutedForeground}
        strokeWidth={2}
        style={{ marginTop: 4 }}
      />
    </Pressable>
  );
}

/** Single card with divided notice rows (home preview + full list). */
export function NoticeListCard({
  notices,
  emptyLabel,
  onPressNotice,
  previewLines = 2,
}: NoticeListCardProps) {
  return (
    <Card className="overflow-hidden">
      {notices.length === 0 ? (
        <Card.Body className="items-center px-4 py-5">
          <Typography type="body-sm" color="muted">
            {emptyLabel}
          </Typography>
        </Card.Body>
      ) : (
        notices.map((notice, index) => (
          <NoticeRow
            key={notice.id}
            notice={notice}
            isLast={index === notices.length - 1}
            previewLines={previewLines}
            onPress={() => onPressNotice(notice.id)}
          />
        ))
      )}
    </Card>
  );
}
