// @ts-check
/**
 * Adds Android 11+ package-visibility <queries>:
 * - UPI apps, which the Easebuzz payment page hands payments to
 *   (src/features/fees/WebCheckoutModal.tsx). Opening a UPI link works without
 *   this; checking which apps are installed does not (V17);
 * - mail apps (SENDTO / VIEW `mailto:`), so the support / account-deletion
 *   email links resolve (src/components/LegalLinks.tsx, access-pending).
 *
 * Idempotent: re-running prebuild never duplicates entries.
 */
const { withAndroidManifest } = require("expo/config-plugins");

const UPI_PACKAGES = [
  "com.google.android.apps.nbu.paisa.user", // Google Pay
  "com.phonepe.app", // PhonePe
  "net.one97.paytm", // Paytm
  "in.org.npci.upiapp", // BHIM
];

const UPI_SCHEME = "upi";

/** [action, scheme] intent queries; each added once. */
const INTENT_QUERIES = [
  ["android.intent.action.VIEW", UPI_SCHEME],
  ["android.intent.action.SENDTO", "mailto"],
  ["android.intent.action.VIEW", "mailto"],
];

/** @type {import("expo/config-plugins").ConfigPlugin} */
const withUpiQueries = (config) =>
  withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    if (!Array.isArray(manifest.queries)) manifest.queries = [];
    if (manifest.queries.length === 0) manifest.queries.push({});
    const queries = manifest.queries[0];

    const packages = queries.package ?? [];
    const existingPackages = new Set(packages.map((p) => p.$["android:name"]));
    for (const name of UPI_PACKAGES) {
      if (!existingPackages.has(name)) packages.push({ $: { "android:name": name } });
    }
    queries.package = packages;

    const intents = queries.intent ?? [];
    for (const [action, scheme] of INTENT_QUERIES) {
      const exists = intents.some(
        (intent) =>
          (intent.action ?? []).some((a) => a.$?.["android:name"] === action) &&
          (intent.data ?? []).some((d) => d.$?.["android:scheme"] === scheme),
      );
      if (!exists) {
        intents.push({
          action: [{ $: { "android:name": action } }],
          data: [{ $: { "android:scheme": scheme } }],
        });
      }
    }
    queries.intent = intents;

    return mod;
  });

module.exports = withUpiQueries;
