/**
 * Parent Chat tab Stack. The thread keeps its composer above the keyboard
 * with one KeyboardAvoidingView offset by the header height, so the root
 * uses the opaque inline header (avatar · Chat · bell), not a large title
 * (a collapsing title would change that offset while typing).
 * CHAT_MESSAGE notifications land here with `?conversationId=` (+ `child`).
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useParentTabRootOptions } from "@/features/shell/header";

export default function ParentChatStack() {
  const { t } = useTranslation();
  const root = useParentTabRootOptions(t("parent.nav.chat"), "inline");
  return (
    <Stack>
      <Stack.Screen name="index" options={root} />
    </Stack>
  );
}
