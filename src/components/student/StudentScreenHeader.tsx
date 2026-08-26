import { Text, View } from "react-native";

import { StudentProfileButton } from "@/components/student/StudentProfileButton";
import { fontDisplay } from "@/theme/fonts";

interface StudentScreenHeaderProps {
  title: string;
  subtitle?: string;
}

/** Shared Fees / Gate Pass / Mess / Complaints page chrome. */
export function StudentScreenHeader({ title, subtitle }: StudentScreenHeaderProps) {
  return (
    <View className="mb-4 flex-row items-start justify-between gap-3 px-4 pt-2">
      <View className="min-w-0 flex-1">
        <Text
          className="text-2xl font-bold text-foreground"
          style={{ fontFamily: fontDisplay }}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text className="mt-0.5 text-sm text-muted-foreground">{subtitle}</Text>
        ) : null}
      </View>
      <StudentProfileButton />
    </View>
  );
}
