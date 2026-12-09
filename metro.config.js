const { getSentryExpoConfig } = require("@sentry/react-native/metro");
const { withUniwindConfig } = require("uniwind/metro");

// Expo's default Metro config plus Sentry's serializer, which injects debug ids
// so EAS builds can upload matching source maps (V16). Uniwind wraps on top.
const config = getSentryExpoConfig(__dirname);

module.exports = withUniwindConfig(config, {
  cssEntryFile: "./global.css",
  dtsFile: "./src/uniwind-types.d.ts",
  // Match NativeWind's previous rem so existing spacing feels familiar
  polyfills: { rem: 14 },
});
