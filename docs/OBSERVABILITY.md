# Observability (V2-PLAN V16)

Crash and error reporting uses **Sentry** (`@sentry/react-native`). There is no
product analytics, session replay, screenshot capture or view-hierarchy capture.

## Where it lives

| File | Purpose |
| --- | --- |
| `src/lib/sentry.ts` | `initSentry()`, navigation integration, `setSentryUser()` (opaque id only), `captureError()` |
| `src/lib/sentry-scrub.ts` | PII scrubber used by `beforeSend`, `beforeSendTransaction` and `beforeBreadcrumb` |
| `app/_layout.tsx` | Calls `initSentry()` at module load, wraps the root with `Sentry.wrap` (only when a DSN is set), registers the Expo Router navigation container, exports the root `ErrorBoundary` |
| `src/components/RootErrorScreen.tsx` | Root error screen: friendly copy (English, `errorBoundary.*`), "Try again" and "Sign out", short Sentry reference id |
| `metro.config.js` | `getSentryExpoConfig` adds debug ids so uploaded source maps match the bundle |
| `app.config.ts` | `@sentry/react-native` config plugin (org/project from `SENTRY_ORG` / `SENTRY_PROJECT`) |

## Runtime configuration (public, bundled)

Set in `.env` for local runs, and per build profile in EAS:

| Variable | Notes |
| --- | --- |
| `EXPO_PUBLIC_SENTRY_DSN` | Public DSN. **Empty = Sentry fully disabled** (no init, no wrap, no navigation hooks). |
| `EXPO_PUBLIC_APP_ENV` | `development`, `preview` or `production`; becomes the Sentry `environment`. Already set per profile in `eas.json`. Falls back to `development` under `__DEV__`, otherwise `production`. |

Traces: `tracesSampleRate` is `0.1` in production and `1.0` elsewhere.

Release / dist: `<applicationId>@<nativeApplicationVersion>+<nativeBuildVersion>`
and `<nativeBuildVersion>` from `expo-application`, which is the same naming the
Sentry native build steps upload under. When those values are not available the
native SDK's default is used.

## Build-time secrets (EAS only, never in `.env`)

These are read by the Sentry build steps during `eas build` to upload source maps
and native debug symbols. They must **not** be `EXPO_PUBLIC_` and must never be
committed or bundled.

| Variable | Visibility | Notes |
| --- | --- | --- |
| `SENTRY_AUTH_TOKEN` | **secret** | Org auth token with `project:releases` + `org:read` scope. |
| `SENTRY_ORG` | plain text | Sentry organisation slug. |
| `SENTRY_PROJECT` | plain text | Sentry project slug. |
| `SENTRY_URL` | plain text | Only for self-hosted Sentry. |

Create them once per EAS environment (EAS CLI >= 13; older CLIs used `eas secret:create`):

```sh
eas env:create --name SENTRY_AUTH_TOKEN --value <token> --visibility secret --environment production
eas env:create --name SENTRY_AUTH_TOKEN --value <token> --visibility secret --environment preview
eas env:create --name SENTRY_ORG --value <org-slug> --visibility plaintext --environment production
eas env:create --name SENTRY_PROJECT --value <project-slug> --visibility plaintext --environment production
eas env:create --name EXPO_PUBLIC_SENTRY_DSN --value <dsn> --visibility plaintext --environment production
eas env:create --name SENTRY_ORG --value <org-slug> --visibility plaintext --environment preview
eas env:create --name SENTRY_PROJECT --value <project-slug> --visibility plaintext --environment preview
eas env:create --name EXPO_PUBLIC_SENTRY_DSN --value <dsn> --visibility plaintext --environment preview
# Optional: the same three (and the token) for --environment development, so
# internal dev-client builds report too.
```

The same DSN is fine for every environment: `EXPO_PUBLIC_APP_ENV` (set per
profile in `eas.json`) separates the events by Sentry `environment`.

**An EAS environment without `EXPO_PUBLIC_SENTRY_DSN` produces builds with Sentry
fully disabled.** Without `SENTRY_ORG` / `SENTRY_PROJECT` (or without
`SENTRY_AUTH_TOKEN`) the build still succeeds, but source maps are not uploaded
and stack traces stay minified. Never put the DSN or the token in `eas.json`;
`SENTRY_AUTH_TOKEN` stays a secret-visibility EAS env only.

## PII scrubbing

`sendDefaultPii` is `false`. Every error event, transaction and breadcrumb is
passed through `sentry-scrub.ts`, which removes:

- Indian phone numbers (`+91 98765 43210`, `919876543210`, `09876543210`, `9876543210`).
- Email addresses.
- Values of known personal keys at any depth (`full_name`, `name`, `phone`, `email`,
  `guardian_name`, `address`, `date_of_birth`, `aadhaar*`, `pan*`, `password`, `otp`, ...).
  Plain `name` is kept inside Sentry `contexts` (`os.name`, `app.name`), but the
  device's user-given name is dropped.
- `Authorization`, `Cookie`, `apikey` headers, `Bearer` tokens, Supabase JWTs,
  `access_token` / `refresh_token` values and `sb_publishable_` / `sb_secret_` keys.
- The query string and fragment of every URL (Supabase filters carry ids and
  phone numbers; auth deep links carry tokens in the fragment).
- One-time codes mentioned in log text (`otp 123456`).
- `user` is reduced to `{ id }` (the Supabase auth user id).

Error messages are never rendered on the error screen; only the first 8
characters of the Sentry event id are shown so support can find the event.

When adding new fields that hold personal data, add their keys to
`SENSITIVE_KEYS` in `sentry-scrub.ts`.

## Verifying on a device

Not possible in Expo Go for native crashes; use a development or preview build
with `EXPO_PUBLIC_SENTRY_DSN` set:

1. Throw from a screen (temporary) and confirm the root error screen shows, with
   a reference id, and that the event appears in Sentry with `[phone]` /
   `[email]` / `[Filtered]` replacements and readable (symbolicated) frames.
2. "Try again" re-renders the app; "Sign out" ends the session and lands on login.
3. Navigate between tabs and confirm navigation transactions (preview builds sample 100%).
