import { useEffect, useState } from "react";
import { AppState, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { supabaseUrl } from "@/lib/supabase";

async function probeOnline(): Promise<boolean> {
  if (!supabaseUrl) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/health`, {
      method: "GET",
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function OfflineBanner() {
  const { t } = useTranslation();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let mounted = true;

    async function check() {
      const online = await probeOnline();
      if (mounted) setOffline(!online);
    }

    void check();
    const interval = setInterval(() => void check(), 20_000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });

    return () => {
      mounted = false;
      clearInterval(interval);
      sub.remove();
    };
  }, []);

  if (!offline) return null;

  return (
    <View
      accessibilityRole="alert"
      className="bg-warning px-3 py-2"
      style={{ zIndex: 50 }}
    >
      <Text className="text-center text-xs font-semibold text-foreground">
        {t("common.offline")}
      </Text>
    </View>
  );
}
