/**
 * Warden shell — Stack over tabs so profile / mess / notices / detail screens
 * push above tabs and router.back() returns to the previous screen.
 */
import { View } from "react-native";
import { Stack } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function WardenLayout() {
  const insets = useSafeAreaInsets();

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      <Stack screenOptions={{ headerShown: false, animation: "slide_from_right" }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="student-detail" options={{ title: "Student" }} />
        <Stack.Screen name="student-edit" options={{ title: "Edit Student" }} />
        <Stack.Screen name="profile" options={{ title: "Profile" }} />
        <Stack.Screen name="profile-edit" options={{ title: "Edit Profile" }} />
        <Stack.Screen name="change-password" options={{ title: "Change Password" }} />
        <Stack.Screen name="mess" options={{ title: "Mess" }} />
        <Stack.Screen name="notices" options={{ title: "Notices" }} />
        <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
        <Stack.Screen name="activity" options={{ title: "Activity" }} />
        <Stack.Screen name="reports" options={{ title: "Reports" }} />
      </Stack>
    </View>
  );
}
