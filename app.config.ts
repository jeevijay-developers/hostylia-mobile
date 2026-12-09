/// <reference types="node" />
import { closeSync, existsSync, openSync, readSync } from "node:fs";
import { join } from "node:path";

import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Typed Expo config (replaces app.json).
 *
 * Kept as TypeScript only for values that depend on the build environment:
 * - android.googleServicesFile: EAS file env var GOOGLE_SERVICES_JSON, else a
 *   local ./google-services.json if present, else omitted (prebuild would fail
 *   on a missing file). A production Android build ON EAS without it fails
 *   the config load instead (resolveGoogleServicesFile).
 * - Release builds on EAS (preview / production) fail the config load when the
 *   Supabase URL / publishable key are missing (assertSupabaseEnv).
 * - Sentry org/project: SENTRY_ORG / SENTRY_PROJECT (the auth token is read by
 *   the Sentry build step from SENTRY_AUTH_TOKEN and is never put in config).
 * - expo-notifications iOS aps-environment: IOS_APS_ENVIRONMENT (set per profile
 *   in eas.json), else production for APP_ENV=production, else development
 *   (see resolveApsEnvironment).
 */

// Native colours baked into the build. They copy src/theme/tokens.ts (this file
// cannot read CSS variables); scripts/check-theme-tokens.mjs fails when they drift.
/** tokens.ts `light.primary`: notification tint, primaryColor. */
const BRAND_TEAL = "#00696F";
/** tokens.ts `light.background`: splash and adaptive-icon background. */
const CANVAS = "#F6F8F8";
/** tokens.ts `dark.background`: the dark-mode splash. */
const CANVAS_DARK = "#070B18";

/**
 * Android status-bar / notification small icon. Android draws it from the
 * ALPHA channel only, so it must be a real PNG with transparency (white glyph
 * on transparent), square. scripts/check-notification-icon.mjs checks the
 * pixels; the header check below stops a config load (prebuild, EAS build)
 * from ever using a JPEG or an opaque image again.
 */
const NOTIFICATION_ICON = "./assets/notification-icon.png";

function assertNotificationIcon(projectRoot: string): void {
  const file = join(projectRoot, NOTIFICATION_ICON);
  const header = Buffer.alloc(26);
  let read = 0;
  try {
    const fd = openSync(file, "r");
    try {
      read = readSync(fd, header, 0, header.length, 0);
    } finally {
      closeSync(fd);
    }
  } catch {
    throw new Error(`expo-notifications icon ${NOTIFICATION_ICON} is missing.`);
  }
  const isPng = read === header.length && header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const width = isPng ? header.readUInt32BE(16) : 0;
  const height = isPng ? header.readUInt32BE(20) : 0;
  // IHDR colour type 4 (grey + alpha) or 6 (RGBA): an alpha channel.
  const colorType = isPng ? header[25] : -1;
  if (!isPng || width !== height || width < 96 || (colorType !== 4 && colorType !== 6)) {
    throw new Error(
      `expo-notifications icon ${NOTIFICATION_ICON} must be a square PNG (>= 96 px) with an alpha channel ` +
        "(white glyph on transparent). Run: node scripts/check-notification-icon.mjs",
    );
  }
}

const CAMERA_USAGE =
  "Hostylia uses the camera to scan gate-pass QR codes and to take your profile photo, photos of your KYC documents and photos for complaints.";
const PHOTOS_USAGE =
  "Hostylia needs access to your photos so you can upload your profile photo, KYC documents and complaint photos.";
const FACE_ID_USAGE = "Hostylia uses Face ID to unlock your saved session.";
// English only (owner decision D-EN, 2026-12-08): no translated InfoPlist strings.

/** True on an EAS build worker (not a local `expo config` / `eas build` evaluation). */
function isEasBuildWorker(): boolean {
  return process.env.EAS_BUILD === "true";
}

function resolveGoogleServicesFile(projectRoot: string): string | undefined {
  const fromEnv = process.env.GOOGLE_SERVICES_JSON?.trim();
  const resolved = fromEnv
    ? fromEnv
    : existsSync(join(projectRoot, "google-services.json"))
      ? "./google-services.json"
      : undefined;
  // A production Android binary without google-services.json can never register
  // for push, and no JS update can fix that (docs/PUSH-SETUP.md §2.1 step 6):
  // fail the build on the EAS worker. Local runs, iOS builds and preview /
  // development builds still load without it (push is then off on Android).
  if (
    !resolved &&
    isEasBuildWorker() &&
    process.env.APP_ENV === "production" &&
    process.env.EAS_BUILD_PLATFORM === "android"
  ) {
    throw new Error(
      "GOOGLE_SERVICES_JSON is not set for this EAS environment: a production Android build would ship without FCM. " +
        "Add the file env var (docs/PUSH-SETUP.md §2.1) and rebuild.",
    );
  }
  if (resolved && fromEnv && isEasBuildWorker() && !existsSync(resolved)) {
    throw new Error(`GOOGLE_SERVICES_JSON points to a missing file: ${resolved}`);
  }
  return resolved;
}

/**
 * src/lib/supabase.ts throws at import in a release build without these, which
 * crashes the app on launch before Sentry can start. Catch it at build time on
 * the EAS worker for preview / production instead; local `expo start` and dev
 * builds are unaffected.
 */
function assertSupabaseEnv(): void {
  const appEnv = process.env.EXPO_PUBLIC_APP_ENV;
  if (!isEasBuildWorker() || (appEnv !== "production" && appEnv !== "preview")) return;
  const missing = ["EXPO_PUBLIC_SUPABASE_URL", "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY"].filter(
    (key) => !process.env[key]?.trim(),
  );
  if (missing.length > 0) {
    throw new Error(
      `Missing ${missing.join(", ")} for an EAS ${appEnv} build; set them in the EAS environment.`,
    );
  }
}

/**
 * iOS `aps-environment` entitlement, written by the expo-notifications plugin
 * `mode`. It must match the provisioning profile the build is signed with:
 * every EAS device build is signed with an ad hoc profile (internal
 * distribution: the `development` dev client and `preview`) or an App Store
 * profile (`production`), and both carry `production`. Only a local
 * Xcode-signed run (`expo run:ios --device`, development profile) and the
 * simulator use `development`. expo-notifications reads the environment from
 * embedded.mobileprovision at runtime (expo-application
 * getIosPushNotificationServiceEnvironmentAsync) to tell Expo which APNs
 * gateway the token belongs to.
 *
 * IOS_APS_ENVIRONMENT ("production" | "development") wins; any other value
 * fails the config load so a typo cannot silently build the wrong entitlement.
 * Unset: production for APP_ENV=production, else development (local runs).
 */
function resolveApsEnvironment(): "development" | "production" {
  const raw = process.env.IOS_APS_ENVIRONMENT?.trim().toLowerCase();
  if (raw === "production" || raw === "development") return raw;
  if (raw) {
    throw new Error(
      `IOS_APS_ENVIRONMENT must be "production" or "development" (got "${process.env.IOS_APS_ENVIRONMENT ?? ""}").`,
    );
  }
  return process.env.APP_ENV === "production" ? "production" : "development";
}

function sentryPluginProps(): { organization?: string; project?: string; url?: string } {
  // Only pass keys that are set, so the Sentry plugin falls back to env at build time
  // (and warns) instead of writing empty values.
  const props: { organization?: string; project?: string; url?: string } = {};
  if (process.env.SENTRY_ORG) props.organization = process.env.SENTRY_ORG;
  if (process.env.SENTRY_PROJECT) props.project = process.env.SENTRY_PROJECT;
  if (process.env.SENTRY_URL) props.url = process.env.SENTRY_URL;
  return props;
}

/** Razorpay Android SDK keep rules (minify/R8 is on for release builds). */
const RAZORPAY_PROGUARD_RULES = [
  "-keepattributes *Annotation*",
  "-dontwarn com.razorpay.**",
  "-keep class com.razorpay.** {*;}",
  "-optimizations !method/inlining/",
  "-keepclasseswithmembers class * {",
  "  public void onPayment*(...);",
  "}",
].join("\n");

export default ({ config, projectRoot }: ConfigContext): ExpoConfig => {
  const apsEnvironment = resolveApsEnvironment();
  const googleServicesFile = resolveGoogleServicesFile(projectRoot);
  assertNotificationIcon(projectRoot);
  assertSupabaseEnv();

  return {
    ...config,
    name: "Hostylia",
    slug: "hostylia-mobile",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    scheme: "hostylia",
    userInterfaceStyle: "automatic",
    primaryColor: BRAND_TEAL,
    backgroundColor: CANVAS,
    updates: {
      enabled: false,
      checkAutomatically: "NEVER",
      fallbackToCacheTimeout: 0,
    },
    ios: {
      // iPhone-only for v2: on iPad the app runs in iPhone compatibility mode
      // (portrait, no iPad screenshots). Decide BEFORE the first App Store
      // submission: Apple does not allow dropping iPad support afterwards.
      supportsTablet: false,
      bundleIdentifier: "com.hostylia.mobile",
      // No associatedDomains / https App Links: the app routes no https URL
      // (only hostylia:// and expo-router paths). Claiming app.hostylia.com or
      // hostylia.com would pull web-only pages (reset-password, apply, signup,
      // privacy, terms, account-deletion, web hand-offs) into the app's
      // +not-found. If links are needed later, claim ONLY a dedicated prefix
      // (e.g. /m/*) and add app/+native-intent.tsx to route it.
      config: {
        usesNonExemptEncryption: false,
      },
      infoPlist: {
        // UPI apps Razorpay may hand off to via UPI intent (V17).
        LSApplicationQueriesSchemes: ["tez", "phonepe", "paytmmp", "bhim"],
      },
      privacyManifests: {
        NSPrivacyTracking: false,
        NSPrivacyAccessedAPITypes: [
          {
            NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults",
            NSPrivacyAccessedAPITypeReasons: ["CA92.1"],
          },
          {
            NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryFileTimestamp",
            NSPrivacyAccessedAPITypeReasons: ["C617.1"],
          },
          {
            NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategorySystemBootTime",
            NSPrivacyAccessedAPITypeReasons: ["35F9.1"],
          },
          {
            NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryDiskSpace",
            NSPrivacyAccessedAPITypeReasons: ["E174.1"],
          },
        ],
      },
    },
    android: {
      adaptiveIcon: {
        backgroundColor: CANVAS,
        foregroundImage: "./assets/android-icon-foreground.png",
        backgroundImage: "./assets/android-icon-background.png",
        monochromeImage: "./assets/android-icon-monochrome.png",
      },
      package: "com.hostylia.mobile",
      versionCode: 1,
      ...(googleServicesFile ? { googleServicesFile } : {}),
      predictiveBackGestureEnabled: true,
      softwareKeyboardLayoutMode: "resize",
      allowBackup: false,
      permissions: ["android.permission.CAMERA", "android.permission.INTERNET"],
      blockedPermissions: [
        "android.permission.RECORD_AUDIO",
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE",
        "android.permission.READ_MEDIA_AUDIO",
        "android.permission.READ_MEDIA_VIDEO",
        // Prebuild template's "display over other apps" (dev-menu overlay); the
        // app has no overlay. Debug builds re-add it from the debug manifest.
        "android.permission.SYSTEM_ALERT_WINDOW",
      ],
      // No https intentFilters (App Links): see ios.associatedDomains above.
    },
    web: {
      favicon: "./assets/favicon.png",
      bundler: "metro",
    },
    plugins: [
      // No generated /_sitemap screen (a route index of every role portal) in
      // any build; unknown deep links still land on app/+not-found.tsx.
      ["expo-router", { sitemap: false }],
      "expo-secure-store",
      // No expo-localization (package and plugin removed): the app is English only
      // (D-EN, 2026-12-08), so there are no extra CFBundleLocalizations and no
      // per-app language setting.
      "expo-web-browser",
      "expo-font",
      [
        "expo-splash-screen",
        {
          backgroundColor: CANVAS,
          image: "./assets/splash-icon.png",
          imageWidth: 200,
          dark: {
            backgroundColor: CANVAS_DARK,
            image: "./assets/splash-icon.png",
          },
        },
      ],
      [
        "expo-image-picker",
        {
          photosPermission: PHOTOS_USAGE,
          cameraPermission: CAMERA_USAGE,
          microphonePermission: false,
        },
      ],
      [
        "expo-camera",
        {
          // Same string as expo-image-picker: both write NSCameraUsageDescription,
          // and the last plugin wins, so it must cover every camera use.
          cameraPermission: CAMERA_USAGE,
          microphonePermission: false,
          recordAudioAndroid: false,
        },
      ],
      "expo-sharing",
      [
        "expo-notifications",
        {
          icon: NOTIFICATION_ICON,
          color: BRAND_TEAL,
          // FCM messages without a channelId land in the app's "general" channel
          // (created at startup with the other §1.4 channels, src/features/push/channels.ts).
          defaultChannel: "general",
          mode: apsEnvironment,
        },
      ],
      [
        "expo-local-authentication",
        {
          faceIDPermission: FACE_ID_USAGE,
        },
      ],
      ["@sentry/react-native", sentryPluginProps()],
      "./plugins/with-upi-queries.js",
      [
        "expo-build-properties",
        {
          android: {
            compileSdkVersion: 36,
            targetSdkVersion: 36,
            minSdkVersion: 24,
            usesCleartextTraffic: false,
            enableMinifyInReleaseBuilds: true,
            enableShrinkResourcesInReleaseBuilds: true,
            extraProguardRules: RAZORPAY_PROGUARD_RULES,
          },
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
    },
    extra: {
      router: { sitemap: false },
      eas: {
        projectId: "c517d9ad-cd7b-42cf-8fd0-dcf4431c1792",
      },
      legal: {
        privacyPolicyUrl: "https://hostylia.com/privacy",
        termsUrl: "https://hostylia.com/terms",
        accountDeletionUrl: "https://hostylia.com/account-deletion",
      },
    },
  };
};
