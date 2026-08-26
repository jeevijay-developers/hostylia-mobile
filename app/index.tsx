import { Redirect, type Href } from "expo-router";
import { ActivityIndicator, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";

import { destinationForRole } from "@/lib/role-redirect";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";
import { colors } from "@/theme/colors";

export default function IndexScreen() {
  const { t } = useTranslation();
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (mounted) setSession(data.session);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const roleQuery = useResolvedRole();
  const hasSession = Boolean(session);

  if (session === undefined || (hasSession && roleQuery.isLoading)) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator color={colors.primary} />
        <Text className="mt-3 text-sm text-muted-foreground">{t("common.loading")}</Text>
      </View>
    );
  }

  if (!hasSession) {
    return <Redirect href="/login" />;
  }

  if (roleQuery.isError) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-6">
        <Text className="text-center text-destructive">{t("common.errorGeneric")}</Text>
      </View>
    );
  }

  const href = destinationForRole(roleQuery.data?.role ?? null);
  return <Redirect href={href as Href} />;
}
