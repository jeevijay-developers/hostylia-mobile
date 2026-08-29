import { BottomSheet, Button, Typography } from "heroui-native";
import { ImageIcon } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { BlurredBottomSheetOverlay } from "@/components/ui/BlurredOverlays";
import { useThemeColors } from "@/theme/use-theme-colors";

type ProfilePhotoSheetProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onPickGallery: () => void;
  picking?: boolean;
};

export function ProfilePhotoSheet({
  isOpen,
  onOpenChange,
  onPickGallery,
  picking,
}: ProfilePhotoSheetProps) {
  const { t } = useTranslation();
  const colors = useThemeColors();

  if (!isOpen) return null;

  return (
    <BottomSheet isOpen onOpenChange={onOpenChange}>
      <BottomSheet.Portal>
        <BlurredBottomSheetOverlay />
        <BottomSheet.Content>
          <BottomSheet.Close />
          <BottomSheet.Title>{t("student.profileChangePhoto")}</BottomSheet.Title>
          <BottomSheet.Description>
            {t("student.profilePhotoSheetDesc")}
          </BottomSheet.Description>

          <View className="mt-4 gap-3">
            <Button
              variant="primary"
              isDisabled={picking}
              onPress={() => {
                onOpenChange(false);
                onPickGallery();
              }}
            >
              <ImageIcon size={18} color={colors.primaryForeground} strokeWidth={2} />
              <Button.Label>{t("student.profileChoosePhoto")}</Button.Label>
            </Button>
            <Button variant="ghost" onPress={() => onOpenChange(false)}>
              <Button.Label>{t("common.cancel")}</Button.Label>
            </Button>
          </View>

          <Typography type="body-xs" color="muted" className="mt-4 text-center">
            {t("student.profilePhotoSheetHint")}
          </Typography>
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}
