/**
 * Whether this binary includes the @expo/ui native module (SwiftUI /
 * Jetpack Compose views). Dev builds made before @expo/ui was added do not,
 * so the native controls (segmented control, date/time pickers) fall back to
 * their JS versions instead of crashing. Computed once.
 */
import { requireOptionalNativeModule } from "expo";

export const hasExpoUI: boolean = requireOptionalNativeModule("ExpoUI") !== null;
