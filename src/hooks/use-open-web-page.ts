import * as WebBrowser from "expo-web-browser";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { useNotify } from "@/design";

/**
 * Opens a Hostylia web page (a "Continue on web" hand-off) in the in-app
 * browser: Custom Tab on Android, SFSafariViewController on iOS.
 *
 * `openBrowserAsync` rejects when no browser can be opened (no Custom Tabs
 * provider, an activity error, another browser session already open). A bare
 * `void openBrowserAsync(url)` turned that into an unhandled rejection with no
 * feedback; here it becomes the `common.webOpenFailed` toast.
 *
 * `onSettled` runs after the browser closed (iOS), right after it opened
 * (Android resolves with `{ type: "opened" }`), or after a failure: use it to
 * refetch what the user may have changed on the web.
 */
export function useOpenWebPage(): (url: string, onSettled?: () => void) => void {
  const { t } = useTranslation();
  const notify = useNotify();
  return useCallback(
    (url: string, onSettled?: () => void) => {
      void WebBrowser.openBrowserAsync(url)
        .catch(() => notify.error(t("common.webOpenFailed")))
        .finally(() => onSettled?.());
    },
    [notify, t],
  );
}
