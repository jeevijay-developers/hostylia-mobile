import { Button, Dialog } from "heroui-native";

import { BlurredDialogOverlay } from "@/components/ui/BlurredOverlays";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

type SignOutDialogProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  confirming?: boolean;
};

export function SignOutDialog({
  isOpen,
  onOpenChange,
  onConfirm,
  confirming,
}: SignOutDialogProps) {
  const { t } = useTranslation();

  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <BlurredDialogOverlay />
        <Dialog.Content>
          <View className="mb-5 gap-1.5">
            <Dialog.Title>{t("common.signOut")}</Dialog.Title>
            <Dialog.Description>{t("common.signOutConfirm")}</Dialog.Description>
          </View>
          <View className="flex-row justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              onPress={() => onOpenChange(false)}
              isDisabled={confirming}
            >
              <Button.Label>{t("common.cancel")}</Button.Label>
            </Button>
            <Button
              variant="danger"
              size="sm"
              isDisabled={confirming}
              onPress={onConfirm}
            >
              <Button.Label>{t("student.profileSignOut")}</Button.Label>
            </Button>
          </View>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}
