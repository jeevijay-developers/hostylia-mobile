import { Redirect, type Href } from "expo-router";

import { wardenTab } from "@/lib/routes";

/** Warden group has no index screen — land on Daily Brief tab. */
export default function WardenIndexRedirect() {
  return <Redirect href={wardenTab.brief as Href} />;
}
