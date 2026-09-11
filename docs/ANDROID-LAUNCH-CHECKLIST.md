# Android App — Before Launch Checklist

**Checked: 67 / 102**

SMS provider: **MSG91**. Payments: **Razorpay**. Evidence is from repo files and `npx expo config --type public` (SDK 57). Play Console, real-device, and production-secret steps are left unchecked unless this workspace contained proof.

## What's blocking 100%

1. **Google Play Console** — listing, Data safety, content rating, privacy-policy field, AAB upload, testers.
2. **Signing** — upload key in Play App Signing; offline backup of the keystore / EAS credentials.
3. **Live vendor secrets** — confirm Supabase Edge `RAZORPAY_KEY_ID` is `rzp_live_…`, webhook secret, and `MSG91_AUTH_KEY` + Auth Send SMS hook in production (not verifiable from git).
4. **App Links** — host `assetlinks.json` on `https://hostylia.com` / `https://app.hostylia.com` (intent filters are in `app.json` but autoVerify is unproven).
5. **No crash/analytics SDK** — Sentry/Firebase not in the stack (by design for v1); Play still expects you to watch ANRs after upload.
6. **FCM / OS push** — locked decision M8: in-app only; Play notification permission not requested.
7. **Real-device QA** — Student Razorpay capture, MSG91 OTP, TalkBack, offline, back button.
8. **Seeded `__DEV__` OTP accounts** — rotate/disable `HostyliaDevOtp123!` users before a public listing.

---

## 1. App identity & store assets

- [x] Display name is Hostylia (`hostylia-mobile/app.json` `expo.name`)
- [x] Application ID `com.hostylia.mobile` (`app.json` `android.package`; confirmed by `expo config --type public`)
- [x] Launcher icon file exists (`assets/icon.png`, currently copied from brand art)
- [x] Adaptive icon foreground/background/monochrome paths exist (`app.json` `android.adaptiveIcon`)
- [x] Splash configured via `expo-splash-screen` plugin (`app.json` plugins; `assets/splash-icon.png`)
- [x] Portrait lock (`app.json` `orientation`)
- [x] Android status bar (`app.json` `androidStatusBar`)
- [ ] *Play Console store listing: feature graphic, phone screenshots, short/full description, contact email*
- [ ] *Replace copied login-building PNGs with 1024×1024 Play-compliant icon/adaptive layers if review flags them*

## 2. Versioning

- [x] `versionName` / Expo `version` is `1.0.0` (`app.json`, `package.json`)
- [x] `android.versionCode` is `1` (`app.json`; EAS `cli.appVersionSource` is `remote` + production `autoIncrement`)
- [ ] *First AAB for this package has not been uploaded to Play in this workspace*

## 3. Signing, build & packaging

- [x] EAS production profile exists and is not a dev client (`eas.json` `build.production`)
- [x] Production Android artifact is an AAB (`eas.json` `build.production.android.buildType`: `app-bundle`)
- [x] Preview/dev stay APK for internal installs (`eas.json`)
- [x] Release R8 minify + resource shrink (`app.json` `expo-build-properties` `enableMinifyInReleaseBuilds` / `enableShrinkResourcesInReleaseBuilds`)
- [x] Cleartext HTTP disabled (`usesCleartextTraffic`: false)
- [x] Target / compile SDK 36, min SDK 24 (`expo-build-properties`; Expo SDK 57 supports Android 7+ / API 24)
- [x] `android.allowBackup` is false
- [ ] *Create the production AAB: `eas build --platform android --profile production`*
- [ ] *Play App Signing enrolled; upload key stored in EAS credentials*
- [ ] *Offline backup of the Android upload/keystore (not in git; `*.jks` is gitignored)*

## 4. Permissions

- [x] Camera permission copy for QR + profile (`expo-camera` and `expo-image-picker` plugins in `app.json`)
- [x] Microphone / unused storage permissions blocked (`blockedPermissions` includes `RECORD_AUDIO` and broad storage)
- [x] Internet declared (`android.permissions`)
- [ ] *Play Console Data safety / permissions declaration filled to match CAMERA + photos*
- [ ] *Runtime permission UX reviewed on a physical Android 13+ device*

## 5. Privacy, terms & account deletion

- [x] Production privacy URL `https://hostylia.com/privacy` (`app.json` `extra.legal`, hub `src/routes/privacy.tsx`)
- [x] Terms URL `https://hostylia.com/terms` (`src/routes/terms.tsx`)
- [x] Public account-deletion page `https://hostylia.com/account-deletion` (`src/routes/account-deletion.tsx`, footer, sitemap)
- [x] In-app Privacy / Terms / Delete account (login, signup, student/warden/parent surfaces via `LegalLinks`)
- [x] Privacy policy mentions deletion path (`privacy.tsx` “Your Rights”)
- [ ] *Paste the privacy URL into Play Console → App content → Privacy policy*
- [ ] *Legal counsel review of `/privacy`, `/terms`, `/account-deletion` copy*
- [ ] *Deploy hub so `/account-deletion` is live on hostylia.com (route exists in repo; production deploy not verified here)*

## 6. Auth, session & navigation

- [x] Session persisted in SecureStore, not AsyncStorage (`src/lib/supabase.ts`)
- [x] `autoRefreshToken` + `persistSession` enabled
- [x] Signed-out / expired session sends users to login (`src/components/SessionGuard.tsx`)
- [x] Auth gate loading + error (`app/index.tsx`)
- [x] OTP screen hardware/back handling (`app/otp.tsx` `goBack`)
- [x] Profile/header back uses `goBackOrReplace` (`src/lib/navigation.ts`)
- [x] Hardcoded OTP `123456` and test phones are `__DEV__` only (`DEV_OTP_STUB_ENABLED = __DEV__`)
- [ ] *Production phone OTP end-to-end on a real SIM via MSG91 (see §9)*
- [ ] *Rotate or disable seeded `*.hostylia.local` Auth users before public launch*

## 7. API, environment & secrets

- [x] Client uses `EXPO_PUBLIC_SUPABASE_URL` + publishable key only (`src/lib/supabase.ts`, `.env.example`)
- [x] Production builds throw if those env vars are missing (no placeholder keys)
- [x] `.env` gitignored (`hostylia-mobile/.gitignore`)
- [x] Mobile `.env.example` does not include `MSG91_AUTH_KEY`
- [x] MSG91 send helper removed from the mobile repo (`src/lib/msg91.ts` deleted; templates remain documentation-only)
- [x] No `SUPABASE_SERVICE_ROLE_KEY` in mobile app source (grep)
- [ ] *EAS Environment / secrets: set `EXPO_PUBLIC_SUPABASE_*` (and optional `EXPO_PUBLIC_RAZORPAY_KEY_ID`) on the production profile — local `.env` is not the store listing*
- [ ] *Confirm the Supabase project URL in EAS is the production project, not a local/staging API*

## 8. Payments (Razorpay)

- [x] Checkout does not mark invoices paid; UI says webhook confirms capture (`fees.tsx`, `student-payments.ts`)
- [x] Orders created only on Edge `razorpay-create-order` (user JWT; secrets `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`)
- [x] Duplicate taps reuse a PENDING `payment_orders` row for the same invoice + balance
- [x] Order creation authorized for the student or a guardian with `can_pay_fees`
- [x] Webhook verifies `x-razorpay-signature` HMAC (`supabase/functions/razorpay-webhook/index.ts`)
- [x] Webhook dedupes via `webhook_events` (`provider` + `event_id`)
- [x] No card PAN/CVV stored in app (Standard Checkout WebView)
- [x] In-product refunds exist with maker-checker (`src/lib/finance.functions.ts`, accountant refund UI)
- [ ] *No Razorpay Refunds API call exists — gateway refunds still need a follow-up if money must return via Razorpay*
- [ ] *Confirm Edge `RAZORPAY_KEY_ID` is live (`rzp_live_…`) and webhook URL is registered in the Razorpay dashboard*
- [ ] *Pay a real (or Razorpay live-test) invoice on a device and confirm `payments.status = CAPTURED` only after the webhook*

## 9. SMS (MSG91)

- [x] Login OTP SMS is designed for Supabase Auth hook → Edge `send-sms-hook` (HMAC + `MSG91_AUTH_KEY`)
- [x] Shared MSG91 Flow templates live in hub `supabase/functions/_shared/msg91.ts`
- [x] Mobile client does not ship MSG91 auth keys
- [x] Operational SMS (fees overdue, etc.) is queued/sent from hub Edge / jobs, not from Expo
- [ ] *Production: set `MSG91_AUTH_KEY` (and template/sender) on the `send-sms-hook` function; enable Auth “Send SMS” hook; send a real OTP*
- [ ] *DLT / sender ID (`JEEVJY` in docs) approved for transactional traffic in India*

## 10. Notifications / FCM

- [x] In-app notification inbox via `notifications` table (`src/lib/notifications.ts`)
- [ ] *OS push / FCM / `expo-notifications` not implemented (mobile `docs/ARCHITECTURE.md` M8)*
- [ ] *No Android notification icon or POST_NOTIFICATIONS flow*

## 11. Crash reporting & analytics

- [ ] *No Sentry, Crashlytics, or analytics SDK in `package.json` — not added (would be a new heavy SDK)*
- [x] Supabase Edge logs are the existing server monitoring surface (`query_logs` / Dashboard)
- [ ] *After Play upload: watch Android vitals / ANR for the first AAB*

## 12. UX: loading, empty, error, offline

- [x] Shared empty-state component (`src/components/EmptyState.tsx`)
- [x] Student fees: skeleton, empty list, error + retry (`app/(student)/(tabs)/fees.tsx`)
- [x] Root offline banner (`src/components/OfflineBanner.tsx`)
- [x] Font/bootstrap loading screen (`app/_layout.tsx`)
- [ ] *Every list screen does not yet have a uniform error/offline treatment (warden/parent still vary)*

## 13. Accessibility

- [x] Login phone field `accessibilityLabel` (`app/login.tsx`)
- [x] Student profile back / language / completion labels
- [x] Warden profile menus use `accessibilityRole`
- [ ] *TalkBack pass on a real device (forms, tab bar, Razorpay WebView)*

## 14. Deep links / App Links

- [x] Custom scheme `hostylia` (`app.json` `scheme`; Google OAuth redirect uses it)
- [x] HTTPS intent filters for `hostylia.com` and `app.hostylia.com` (`autoVerify: true`)
- [ ] *Host Digital Asset Links (`/.well-known/assetlinks.json`) matching the Play signing cert*
- [ ] *Verify `adb shell am start -a android.intent.action.VIEW -d https://hostylia.com/...` opens the app*

## 15. Security & data protection

- [x] RLS is the authorization boundary (mobile `docs/RULES.md`; hub RLS helpers)
- [x] `check_rate_limit` exists in Postgres (migrations; later grant to `anon` for OTP)
- [x] Debug NDJSON ingest is `__DEV__`-gated (`src/lib/debug-session-log.ts`)
- [x] Razorpay webhook rejects bad signatures with 401
- [ ] *Load test / RLS pair tests not re-run for this launch*
- [ ] *India data-residency / processor list (Razorpay, MSG91, Supabase) confirmed for Play Data safety*

## 16. Testing (device & Play)

- [x] `bun run typecheck` passes on hostylia-mobile after these changes
- [x] `npx expo config --type public` resolves Android package, versionCode 1, plugins
- [ ] *Internal testing track: upload AAB, install on a physical Android phone*
- [ ] *Pre-launch report / Firebase Test Lab*
- [ ] *Student + parent + warden smoke: login, fees pay, gate QR, complaints*

## 17. Production ops & monitoring

- [x] Hub Edge functions present: `razorpay-create-order`, `razorpay-webhook`, `send-sms-hook`, `send-notification`, `generate-receipt`
- [ ] *Pager/alerting on webhook 401/500 and SMS hook failures*
- [ ] *Confirm production site HTTPS (hostylia.com) serves the new `/account-deletion` route*

---

## Launch Approval

| Field | Value |
| --- | --- |
| App name | Hostylia |
| Package name | `com.hostylia.mobile` |
| versionName | `1.0.0` |
| versionCode | `1` |
| Expo SDK | 57.0.0 |
| EAS project | `c517d9ad-cd7b-42cf-8fd0-dcf4431c1792` |
| Payments | Razorpay (Edge + webhook) |
| SMS | MSG91 (Edge `send-sms-hook`) |
| Privacy policy | https://hostylia.com/privacy |
| Account deletion | https://hostylia.com/account-deletion |
| QA sign-off | _blank_ |
| Product sign-off | _blank_ |
| Date | _blank_ |

Do not treat this table as Play Console completion. Upload, forms, and people sign-off remain.
