# Push notifications: setup, deploy and verification

What the owner has to do before Hostylia push works on real phones, how to check it end to end, and what
to look at when it does not. Written 2026-12-08 for V2-PLAN Phase 6 (B16).

The behaviour is specified in `docs/V2-BACKEND-CONTRACT.md`:

- §1.4 covers the push `data` object and the Android channels.
- §1.5 maps each role to its notifications.
- B16 covers the table, the RPCs, the trigger and `push-dispatch`.

---

## 0. How it works (one paragraph)

1. Every notification starts as an `IN_APP` row in `public.notifications`, written by a trigger, an RPC or
   an Edge Function.
2. An `AFTER INSERT` statement trigger (`trg_notifications_enqueue_push`) queues one `PUSH_NOTIFICATION`
   job in `background_jobs` for each row whose recipient has a registered device. It skips rows the bell
   would hide.
3. pg_cron runs `fn_invoke_push_dispatch()` every minute. When a job is due, it calls the `push-dispatch`
   Edge Function with the Vault `INTERNAL_FUNCTION_SECRET`.
4. `push-dispatch` sends each message to the Expo Push API with the right Android `channelId`, and Expo
   forwards it to FCM (Android) or APNs (iOS).
5. The app registers its Expo push token with `fn_register_push_token` after sign-in and permission, and
   unregisters it on logout.

**Where secrets live.** The app holds no secret. The service-role key, `EXPO_ACCESS_TOKEN` and
`INTERNAL_FUNCTION_SECRET` live only in Supabase, as Edge Function secrets and in Vault. The FCM and APNs
credentials live only in EAS.

---

## 1. Prerequisites checklist

| # | What | Where it goes | Secret? |
|---|---|---|---|
| 1 | Firebase project with an Android app for `com.hostylia.mobile` | Firebase console | no |
| 2 | `google-services.json` for that app | EAS file env var `GOOGLE_SERVICES_JSON` | not secret, but keep it out of git |
| 3 | FCM **v1** service-account key (JSON) | EAS credentials (Android → FCM V1) | **yes** |
| 4 | APNs auth key (`.p8`) for the Apple team | EAS credentials (iOS → Push Notifications) | **yes** |
| 5 | `EXPO_ACCESS_TOKEN` (only if "Enhanced push security" is on) | Supabase Edge Function secret | **yes** |
| 6 | Migrations B0 … B16 + `091900` and the `push-dispatch` function deployed | Supabase project `umznrrdqduynifpatslb` | n/a |
| 7 | Vault `INTERNAL_FUNCTION_SECRET` equal to the Edge Function secret of the same name | Supabase | **yes** |

Status on 2026-12-08 (live DB, read-only check):

- `device_push_tokens`, `background_jobs` and `backend_capabilities` do not exist: B0 and B16 are not
  deployed.
- Vault already holds `INTERNAL_FUNCTION_SECRET`.
- pg_cron is in use (9 jobs).

---

## 2. Android: FCM

### 2.1 Firebase project and `google-services.json`

**Done on 2026-12-08 (Firebase CLI):**
- **Project:** `hostylia-489da`. It is the default in `.firebaserc`; `firebase.json` is an empty
  placeholder so the CLI and the Firebase MCP recognise the folder.
- **Android app:** "Hostylia Android", `com.hostylia.mobile`, app ID
  `1:321130189060:android:949032270a27c9d9e60051`.
- **`google-services.json`:** downloaded to the project root and git-ignored. Local builds use it.

Still to do:
- Upload the file to EAS as `GOOGLE_SERVICES_JSON` (step 4).
- Upload the FCM v1 key (§2.2).
- In Google Cloud console → APIs & Services → Credentials, restrict the Android API key to
  `com.hostylia.mobile` plus the release and upload SHA-1 fingerprints.

To regenerate the file:
`npx firebase-tools@latest apps:sdkconfig ANDROID 1:321130189060:android:949032270a27c9d9e60051 -o google-services.json`.

Steps for a new project:

1. Firebase console → Add project (or reuse the company project) → **Add app → Android**.
2. Package name: **`com.hostylia.mobile`**. It must match `android.package` in `app.config.ts`, or FCM
   rejects the token.
3. Download `google-services.json`.
4. Give it to EAS as a **file** environment variable named exactly `GOOGLE_SERVICES_JSON`.
   `app.config.ts` reads `process.env.GOOGLE_SERVICES_JSON`; for a file variable, that value is the path of
   the file on the build machine.

   ```sh
   eas env:create --scope project --name GOOGLE_SERVICES_JSON --type file \
     --value ./google-services.json --environment production
   # repeat with --environment preview and --environment development
   # (check flags with `eas env:create --help` for your eas-cli version)
   ```

5. Local builds (`npx expo run:android`, `expo prebuild`): `app.config.ts` falls back to
   `./google-services.json` in the project root.
   - `.gitignore` lists `google-services.json`, so the local copy stays out of git, and EAS doesn't
     upload it either. EAS builds get it from the `GOOGLE_SERVICES_JSON` file env.
6. Without the file:
   - **Production Android build on EAS** (`APP_ENV=production`, `EAS_BUILD_PLATFORM=android`): the config
     load fails with "GOOGLE_SERVICES_JSON is not set for this EAS environment", so a binary without FCM
     can never ship. A `GOOGLE_SERVICES_JSON` path that does not exist on the worker also fails.
   - **Preview / development builds, iOS builds and local runs:** `android.googleServicesFile` is left
     out of the config. The build succeeds, but `getExpoPushTokenAsync` fails on Android, so the app
     registers nothing. It logs `[push]` in dev only and shows no error.

### 2.2 FCM v1 credentials for Expo

Expo needs a Google service-account key to send through FCM v1. The legacy server key is retired.

1. Firebase console → Project settings → **Service accounts** → **Generate new private key**. This
   downloads a JSON file. **It is a secret:** never commit it, never put it in `EXPO_PUBLIC_*` and never
   put it in the app.
2. Upload it to EAS:

   ```sh
   eas credentials
   # Android → production → Google Service Account
   #   → "Manage your Google Service Account Key for Push Notifications (FCM V1)" → upload the JSON
   ```

3. The key must belong to the **same Firebase project** as `google-services.json`. Otherwise Expo returns
   `MismatchSenderId` (see §6).
4. Delete the local copy of the JSON afterwards.

---

## 3. iOS: APNs

1. You need an Apple Developer Program team with the bundle id **`com.hostylia.mobile`**.
2. Create an APNs key and attach it to the app:

   ```sh
   eas credentials
   # iOS → production → Push Notifications: Manage your Apple Push Notifications Key
   #   → generate a new key (EAS does it with your Apple login) or upload an existing .p8
   ```

   `eas build` also offers this the first time it builds an app that uses `expo-notifications`. One key
   serves every app of the team, in both the sandbox and production environments. `.gitignore` already
   ignores `*.p8`.
3. The `aps-environment` entitlement comes from the `expo-notifications` plugin `mode` in
   `app.config.ts` (`resolveApsEnvironment`). It must match the provisioning profile the build is signed
   with. Every EAS device build is signed with an **ad hoc** profile (internal distribution: the
   `development` dev client and `preview`) or an **App Store** profile (`production`), and both carry
   `production`, so each of those profiles sets `IOS_APS_ENVIRONMENT=production` in `eas.json`.
   `development-simulator` sets `development`. With the variable unset (a local `expo run:ios` signed
   by Xcode with a development profile) it is `development`, or `production` when `APP_ENV=production`.
   Any other value fails the config load. At runtime `expo-notifications` reads the environment from the
   embedded profile and tells Expo which APNs gateway the token belongs to. See §6 if pushes reach Android
   but not iOS.

---

## 4. Backend (owner, web repo branch `feat/mobile-v2-backend`)

> The mobile repo never deploys anything. These steps run from the web repo once the branch is reviewed.

1. **Migrations.** Apply them in the contract §0.1 order: B0 (`090000`) first, then the batch, then
   `20261208091700_push_notifications.sql` (B16), then `20261208091900_push_role_mapping_payloads.sql`.
   `supabase db push` applies them in timestamp order, which satisfies this.
   - B1 (`090300`) and B8 (`091100`) produce the gate and chat rows that the parent and warden pushes
     depend on.
   - `091900` makes fee reminders and web-published notices push-ready (§1.5).
2. **Edge Function.** Deploy it:

   ```sh
   supabase functions deploy push-dispatch --project-ref umznrrdqduynifpatslb
   ```

   `supabase/config.toml` already sets `[functions.push-dispatch] verify_jwt = false`. The function
   authenticates the caller with the `x-hostylia-internal` header, never with a user JWT.
3. **Secrets.**
   - `INTERNAL_FUNCTION_SECRET` is already set for `send-notification`. The Vault secret of the same name
     must hold the same value, because cron sends the Vault value and the function compares it with its
     env.
   - `EXPO_ACCESS_TOKEN` is **optional**. Set it only if expo.dev → project → Settings → "Enhanced push
     security" is on; then Expo rejects pushes without it. Create it at expo.dev → Access tokens (a robot
     user is best), then:

     ```sh
     supabase secrets set EXPO_ACCESS_TOKEN=<token> --project-ref umznrrdqduynifpatslb
     ```

     Never put it in EAS env, `EXPO_PUBLIC_*`, `.env` of the app, or the repo.
4. **Cron.** The B16 migration schedules both jobs itself:
   - `push-dispatch`, `* * * * *`. It calls the function only when a job is due, so idle minutes cost
     nothing.
   - `background-jobs-cleanup`, `30 21 * * *` (03:00 IST).

   Check them:

   ```sql
   select jobname, schedule, active from cron.job
    where jobname in ('push-dispatch', 'background-jobs-cleanup');
   select key from public.backend_capabilities where key in ('B0', 'B1', 'B8', 'B16');
   ```

5. **Mobile follow-up** once B16 is live:
   1. Regenerate `src/lib/db.types.ts` (Supabase MCP `generate_typescript_types`).
   2. Replace the push wrappers in `src/lib/db.pending.ts` with typed `supabase.rpc` calls.
   3. Check that `tsc` is still 0.

   The app needs no other change. It detects `B16` in `backend_capabilities` on the next launch.

---

## 5. Verify end to end on a device

Push needs a **development or release build on a physical device**. The app skips registration on
simulators and in Expo Go (`pushUnsupportedReason()`).

```sh
eas build --profile development --platform android   # and/or --platform ios
```

1. **Register.**
   1. Sign in as a test student, parent or warden.
   2. Accept the priming sheet, or go to Profile → Notifications → Turn on.
   3. Notifications settings → "This device" should read **Connected**.
   4. In the SQL editor:

   ```sql
   select user_id, tenant_id, platform, locale, app_version, last_seen_at, failure_count
     from public.device_push_tokens
    where user_id = '<auth uid>';
   ```

2. **Send a real event.** Use one per role, from the web app or the other phone:
   - warden approves a student's gate pass → the student gets "Gate pass approved" on the **gate**
     channel;
   - gate scan OUT of the student → the parent gets "{name} left the hostel";
   - parent sends a chat message → the warden gets "{name}";
   - student raises a gate pass → the warden gets "New gate pass request".

   Or insert a harmless row for a **test account** (it also appears in that user's bell):

   ```sql
   select public.fn_enqueue_in_app_notification(
     '<tenant id>', '<property id>', '<auth uid>',
     'NOTICE_BROADCAST', 'notice_broadcast',
     '{"title":"Push test","body":"If you can read this, push works","audience":"STUDENT"}',
     'push-test:' || gen_random_uuid());
   ```

3. **Follow the job.** It should reach `COMPLETED` within about a minute:

   ```sql
   select n.id, j.status, j.attempt_count, j.last_error, j.completed_at
     from public.notifications n
     join public.background_jobs j on j.idempotency_key = 'push:' || n.id
    where n.recipient_user_id = '<auth uid>'
    order by n.created_at desc limit 5;
   ```

   Supabase → Edge Functions → `push-dispatch` → Logs shows the counters
   `{claimed, sent, skipped, failed, pruned_tokens}`.
4. **Check on the phone:**
   - [ ] **Foreground:** a banner shows. Gate, chat, fees and complaints play a sound; notices and general
     arrive quietly. With a chat thread open, its own messages raise no banner.
   - [ ] **Background tap:** the right screen opens for the role (contract §1.5), and the row leaves the
     bell.
   - [ ] **Cold start tap** (app killed): the same screen, after the splash and the workspace resolve. A
     push for another workspace of the same tenant switches workspace first.
   - [ ] **Android:** Settings → Apps → Hostylia → Notifications lists six categories (Gate, Fees,
     Complaints, Notices, Chat, General) in English.
   - [ ] **Badge:** the app icon count equals the unread count of the active hostel (capped at 100), in the
     foreground and after a background push (push-dispatch's `badge` counts the push's tenant only).
   - [ ] **Logout:** the `device_push_tokens` row disappears, and no further pushes arrive.
   - [ ] **Logout with notifications in the tray:** after signing out (and after a revoked / expired
     session) the tray / Notification Center holds no Hostylia notifications (Android and iOS). A workspace
     switch keeps them (same person).
   - [ ] **Logout offline** (airplane mode, then sign out): within a minute of reconnecting, pushes for that
     user stop (the app destroyed its native token; the next send gets `DeviceNotRegistered` and the row
     is pruned). Signing in again registers a fresh token.
   - [ ] **Android lock screen** (secure lock, "hide sensitive content" on): Gate, Fees, Complaints, Chat and
     General show "contents hidden"; Notices follow the phone setting. The status-bar icon is the white
     "H" glyph, not a filled square.
   - [ ] **Language:** push titles and bodies arrive in English. (The former "Hindi push gap" is not
     applicable: owner decision D-EN, 2026-12-08, makes both apps and every notification English only;
     `device_push_tokens.locale` is always `en`, contract §1.4.)

---

## 6. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| No `device_push_tokens` row | Simulator or Expo Go; permission not granted; no EAS `projectId`; `B16` not in `backend_capabilities` (the app skips, then retries next launch); a workspace with no tenant (Super Admin, access pending) | Check Notifications settings → "This device". It names the reason (Not supported / Not live yet / Not connected). |
| Android registers nothing | The build had no `google-services.json` (`GOOGLE_SERVICES_JSON` env missing for that EAS environment) | Add the file env var for that environment and rebuild. A JS update cannot fix this. Production EAS Android builds now fail at config load instead (§2.1 step 6); preview / development builds still build without it, with push off. |
| Job `COMPLETED`, `last_error` mentions `DeviceNotRegistered`; token row gone | The app was uninstalled, or the token rotated | Expected. The token is **pruned**. The app registers again on its next launch. |
| Jobs keep going back to `PENDING` with `InvalidCredentials` | FCM v1 key or APNs key missing or wrong in EAS credentials | Fix it with `eas credentials`. Tokens are deliberately **not** pruned for this error. The jobs retry with backoff, up to `max_attempts`, then `DEAD_LETTER`. |
| `MismatchSenderId` | `google-services.json` and the FCM v1 key come from different Firebase projects | Use one project for both, then rebuild (the json is baked into the binary). |
| Jobs stay `PENDING`; no function logs | The cron job is missing or inactive, or Vault has no `INTERNAL_FUNCTION_SECRET` (Postgres logs "push-dispatch skipped") | Check `cron.job` and Vault (§4). |
| Function returns `401 UNAUTHORIZED` | Vault `INTERNAL_FUNCTION_SECRET` ≠ the Edge Function secret | Make them identical. |
| Expo rejects every message (HTTP 401) | "Enhanced push security" is on but `EXPO_ACCESS_TOKEN` is not set | Set the Edge Function secret (§4.3). |
| A student gets no push except KYC results | KYC is not verified. Push copies the bell rule (`is_student_kyc_verified`): only `KYC_APPROVED` / `KYC_REJECTED` reach an unverified student. | Expected. Verify the KYC. |
| A parent gets no fee or notice push | The guardian has portal access off (link or account), the link is unlinked, or `can_pay_fees` / `can_view_notices` is off (§1.5) | Expected. Check the student's guardian flags on web. |
| Android: a category is silent or never pops up | **A channel's importance cannot be raised once it exists.** Android keeps the user's or first-created importance for that channel id for the life of the install. Changing `IMPORTANCE` in `src/features/push/channels.ts` does nothing on phones that already have the channel. | The user can raise it in system settings (Notifications settings → Categories opens the page), or reinstall. To change a default for everyone you would need a **new channel id**, and `push-dispatch` `channelFor` and contract §1.4 must change with it. Channel ids are a contract; never rename one casually. |
| Android 13+: the permission prompt never shows | No channel existed yet | The app creates the six channels at startup, before any prompt (`ensureAndroidChannels`). If you change that order, keep channels first. |
| An iOS build gets no pushes while Android does | `aps-environment` does not match the signing profile, or the APNs key is missing (§3). | Check the profile's `env` in `eas.json`: `development`, `preview` and `production` must set `IOS_APS_ENVIRONMENT=production` (ad hoc and App Store profiles use the production gateway). A local `expo run:ios --device` build leaves it unset, so it gets `development` (sandbox), matching Xcode's development profile. Rebuild after a change; a JS update cannot change an entitlement. |
| A push opens the inbox instead of a screen | The user has no workspace in that tenant, or the role has no mobile screen for that event (contract §1.5, "open the inbox detail sheet") | Expected. |
| Two identical pushes, rarely | The dispatcher crashed after sending but before finishing the job | An accepted risk (contract B16). |
| Pushes continue after the session expired without logout | Unregistering needs a JWT, so the row stays | The app destroys its native token when it sees it is signed out (SIGNED_OUT, launch or foreground while signed out, `retireSignedOutPushToken`), so the next send gets `DeviceNotRegistered` and the row is pruned. Until the app runs again, pushes can still arrive (the OS shows them; the app hides foreground ones while signed out). |
| Android: lock-screen visibility does not change after an app update | Like importance, a channel's lock-screen visibility is fixed when the channel is created | Reinstall (dev phones), or a new channel id (see the importance row). |
