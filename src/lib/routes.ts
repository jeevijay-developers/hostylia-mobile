import type { Href } from "expo-router";

/** Student tab screens live under `(tabs)` after the Stack-over-Tabs layout. */
export const studentTab = {
  home: "/(student)/(tabs)/home",
  fees: "/(student)/(tabs)/fees",
  gatePass: "/(student)/(tabs)/gate-pass",
  mess: "/(student)/(tabs)/mess",
  complaints: "/(student)/(tabs)/complaints",
} as const satisfies Record<string, Href>;

/** Student stack screens sit above tabs on the parent Stack. */
export const studentStack = {
  profile: "/(student)/profile",
  profileEdit: "/(student)/profile-edit",
  notices: "/(student)/notices",
  noticeDetail: "/(student)/notice-detail",
} as const satisfies Record<string, Href>;

/** Warden stack screens sit above tabs on the parent Stack. */
export const wardenStack = {
  profile: "/(warden)/profile",
  profileEdit: "/(warden)/profile-edit",
  notifications: "/(warden)/notifications",
  mess: "/(warden)/mess",
  notices: "/(warden)/notices",
  activity: "/(warden)/activity",
  reports: "/(warden)/reports",
  studentDetail: "/(warden)/student-detail",
  studentEdit: "/(warden)/student-edit",
} as const satisfies Record<string, Href>;

/** Warden tab screens live under `(tabs)`. */
export const wardenTab = {
  brief: "/(warden)/(tabs)/brief",
  students: "/(warden)/(tabs)/students",
  attendance: "/(warden)/(tabs)/attendance",
  complaints: "/(warden)/(tabs)/complaints",
  gate: "/(warden)/(tabs)/gate",
} as const satisfies Record<string, Href>;
