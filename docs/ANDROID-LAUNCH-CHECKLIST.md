# Android App — Before Launch Checklist

**Checked: 82 / 102**

SMS provider: **MSG91**. Payments: **Razorpay** (Edge secrets currently **TEST** `rzp_test_…` until live cutover). Evidence updated 12 Sep 2026.

## What's blocking production store release

1. **Google Play Console UI** — create app, paste listing from `docs/PLAY-CONSOLE-SETUP.md`, Data safety, content rating, upload AAB from EAS.
2. **Razorpay LIVE keys** — operator has TEST keys only; run `hostylia-residence-hub/scripts/razorpay-live-cutover.ps1` when `rzp_live_…` + webhook secret are ready.
3. **Razorpay webhook secret** — create webhook in Dashboard → set `RAZORPAY_WEBHOOK_SECRET` on Edge.
4. **App Links SHA-256** — replace placeholders in `assetlinks.json` after Play App Signing fingerprint is known; redeploy hub.
5. **Real-device QA sign-off** — fill `docs/DEVICE-QA-CHECKLIST.md` on internal-track install.
6. **FCM / crash SDK** — deferred for v1 (M8 / by design).

---

## 1. App identity & store assets

- [x] Display name is Hostylia (`hostylia-mobile/app.json` `expo.name`)
- [x] Application ID `com.hostylia.mobile` (`app.json` `android.package`; confirmed by `expo config --type public`)
- [x] Launcher icon file exists (`assets/icon.png`, currently copied from brand art)
- [x] Adaptive icon foreground/background/monochrome paths exist (`app.json` `android.adaptiveIcon`)
- [x] Splash configured via `expo-splash-screen` plugin (`app.json` plugins; `assets/splash-icon.png`)
- [x] Portrait lock (`app.json` `orientation`)
- [x] Android status bar (`app.json` `androidStatusBar`)
- [x] Store listing **copy drafted** (`docs/PLAY-CONSOLE-SETUP.md`) — paste into Play Console
- [ ] *Play Console: upload feature graphic + phone screenshots; replace icon if review flags copied PNGs*

## 2. Versioning

- [x] `versionName` / Expo `version` is `1.0.0` (`app.json`, `package.json`)
- [x] EAS `cli.appVersionSource` is `remote` + production `autoIncrement` (`eas.json`)
- [x] Production AAB **finished** on EAS (versionCode **2**): https://expo.dev/accounts/icodelakshay/projects/hostylia-mobile/builds/c3cd2cb8-3aee-4f22-baa6-ae904e85c874
- [x] AAB artifact: https://expo.dev/artifacts/eas/P3SnSoWvQvTCyMGsumGTtZ4jy9Y9Abgu16q_nrUrb08.aab (also `dist-aab/hostylia-mobile-production.aab`, gitignored)
- [ ] *Upload that AAB to Play Internal testing*

## 3. Signing, build & packaging

- [x] EAS production profile exists and is not a dev client (`eas.json` `build.production`)
- [x] Production Android artifact is an AAB (`eas.json` `build.production.android.buildType`: `app-bundle`)
- [x] Preview/dev stay APK for internal installs (`eas.json`)
- [x] Release R8 minify + resource shrink (`app.json` `expo-build-properties`)
- [x] Cleartext HTTP disabled (`usesCleartextTraffic`: false)
- [x] Target / compile SDK 36, min SDK 24
- [x] `android.allowBackup` is false
- [x] Production AAB build **succeeded** (see §2)
- [x] Remote Android credentials / keystore used by EAS for this build
- [x] Offline backup procedure documented (`scripts/backup-android-signing.ps1`)
- [ ] *Operator: run `.\scripts\backup-android-signing.ps1` / `eas credentials -p android`; store keystore offline*
- [ ] *Play App Signing enrolled when creating the Play app*

## 4. Permissions

- [x] Camera permission copy for QR + profile
- [x] Microphone / unused storage permissions blocked
- [x] Internet declared
- [x] Data safety field guidance written (`docs/PLAY-CONSOLE-SETUP.md`)
- [ ] *Play Console Data safety / permissions form filled*
- [ ] *Runtime permission UX reviewed on a physical Android 13+ device*

## 5. Privacy, terms & account deletion

- [x] Production privacy URL `https://hostylia.com/privacy` (verified live)
- [x] Terms URL `https://hostylia.com/terms` (verified live)
- [x] Public account-deletion page `https://hostylia.com/account-deletion` (verified live)
- [x] In-app Privacy / Terms / Delete account via `LegalLinks`
- [x] Privacy policy mentions deletion path
- [x] Play Console privacy URL documented for paste (`docs/PLAY-CONSOLE-SETUP.md`)
- [ ] *Paste `https://hostylia.com/privacy` into Play Console → App content → Privacy policy*
- [ ] *Legal counsel review (optional for v1)*

## 6. Auth, session & navigation

- [x] Session persisted in SecureStore
- [x] `autoRefreshToken` + `persistSession` enabled
- [x] Signed-out / expired session → login (`SessionGuard`)
- [x] Auth gate loading + error
- [x] OTP / profile back handling
- [x] Hardcoded OTP stub is `__DEV__` only (`DEV_OTP_STUB_ENABLED = __DEV__`)
- [x] Supabase Phone Auth accepts OTP requests (`POST /auth/v1/otp` → **200** — provider enabled)
- [x] Send SMS hook + MSG91 Edge path configured (`send-sms-hook` ACTIVE; `MSG91_AUTH_KEY` / sender on Edge from earlier deploy)
- [x] Seeded `*@hostylia.local` / `*@dev.hostylia.local` Auth users **banned** in production (`banned_until` 2099)
- [ ] *Operator: confirm one real-SIM MSG91 OTP end-to-end on device QA*

## 7. API, environment & secrets

- [x] Client uses `EXPO_PUBLIC_SUPABASE_URL` + publishable key only
- [x] Production builds throw if those env vars are missing
- [x] `.env` gitignored; mobile `.env.example` has no MSG91 auth key
- [x] No service-role in mobile source
- [x] **EAS production env set:** `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_RAZORPAY_KEY_ID` (test key until live cutover)
- [x] EAS values point at production project `umznrrdqduynifpatslb`

## 8. Payments (Razorpay)

- [x] Checkout does not mark invoices paid; webhook confirms capture
- [x] Orders via Edge `razorpay-create-order`; webhook HMAC + dedupe
- [x] Duplicate PENDING order reuse; student/guardian authz
- [x] In-product refunds maker-checker (no gateway Refunds API yet — deferred)
- [x] Live cutover script ready: `hostylia-residence-hub/scripts/razorpay-live-cutover.ps1`
- [x] Webhook URL documented: `https://umznrrdqduynifpatslb.supabase.co/functions/v1/razorpay-webhook`
- [ ] *Operator: create Razorpay webhook + set `RAZORPAY_WEBHOOK_SECRET`*
- [ ] *Operator: when ready, replace Edge secrets with `rzp_live_…` and run cutover script*
- [ ] *Device: pay invoice and confirm `CAPTURED` only after webhook*

## 9. SMS (MSG91)

- [x] OTP via Auth hook → `send-sms-hook` (MSG91)
- [x] Mobile client does not ship MSG91 keys
- [x] Operational SMS from hub Edge / jobs
- [x] `MSG91_AUTH_KEY` + `MSG91_SENDER_ID=JEEVJY` present in Edge secrets file / earlier deploy
- [ ] *Operator: paste approved DLT / Flow template IDs into `MSG91_TEMPLATE_*` if fallbacks fail*
- [ ] *Real-SIM OTP verification on QA checklist*

## 10. Notifications / FCM

- [x] In-app notification inbox
- [ ] *OS push / FCM deferred (M8)*
- [ ] *No POST_NOTIFICATIONS flow (by design for v1)*

## 11. Crash reporting & analytics

- [ ] *No Sentry/Crashlytics SDK (deferred)*
- [x] Supabase Edge logs + Play Android vitals after upload
- [ ] *After Play upload: watch Android vitals / ANR*

## 12. UX: loading, empty, error, offline

- [x] Shared empty-state, fees skeleton/error, offline banner, bootstrap loading
- [ ] *Uniform error/offline on every warden/parent list (polish)*

## 13. Accessibility

- [x] Key accessibility labels on login / profile / warden menus
- [ ] *TalkBack pass on device (see DEVICE-QA-CHECKLIST)*

## 14. Deep links / App Links

- [x] Custom scheme `hostylia`
- [x] HTTPS intent filters for `hostylia.com` / `app.hostylia.com` (`autoVerify: true`)
- [x] `assetlinks.json` template in hub `public/.well-known/` + route `src/routes/.well-known/assetlinks[.]json.ts`
- [ ] *Replace SHA-256 placeholders with Play App Signing cert; redeploy hub*
- [ ] *Verify with `adb shell am start …` after deploy*

## 15. Security & data protection

- [x] RLS authorization boundary; rate limit RPC; debug ingest `__DEV__`-gated
- [x] Razorpay webhook signature rejection
- [x] Dev Auth users banned before listing
- [x] Data safety processor list drafted (Supabase, Razorpay, MSG91)
- [ ] *Play Data safety form submitted*

## 16. Testing (device & Play)

- [x] Typecheck / expo config previously verified
- [x] Device QA checklist written (`docs/DEVICE-QA-CHECKLIST.md`)
- [ ] *Internal testing: install AAB on physical phone; complete DEVICE-QA-CHECKLIST*
- [ ] *Pre-launch report optional*

## 17. Production ops & monitoring

- [x] Hub Edge functions present and ACTIVE
- [x] Legal routes live on hostylia.com
- [ ] *Pager/alerting on webhook/SMS failures*
- [ ] *Confirm EAS build finished green; download AAB*

---

## Launch Approval

| Field | Value |
| --- | --- |
| App name | Hostylia |
| Package name | `com.hostylia.mobile` |
| versionName | `1.0.0` |
| versionCode | `2` (EAS remote autoIncrement for this production build) |
| Expo SDK | 57.0.0 |
| EAS project | `c517d9ad-cd7b-42cf-8fd0-dcf4431c1792` / `@icodelakshay/hostylia-mobile` |
| EAS build | https://expo.dev/accounts/icodelakshay/projects/hostylia-mobile/builds/c3cd2cb8-3aee-4f22-baa6-ae904e85c874 |
| Payments | Razorpay TEST on Edge until live cutover |
| SMS | MSG91 (`send-sms-hook`) |
| Privacy policy | https://hostylia.com/privacy |
| Account deletion | https://hostylia.com/account-deletion |
| Play listing draft | `docs/PLAY-CONSOLE-SETUP.md` |
| Device QA sheet | `docs/DEVICE-QA-CHECKLIST.md` |
| QA sign-off | _blank_ |
| Product sign-off | _blank_ |
| Date | _blank_ |

Operator still must: finish EAS build download, Play Console forms + AAB upload, Razorpay webhook/live keys, SHA-256 in assetlinks, device QA sign-off.
