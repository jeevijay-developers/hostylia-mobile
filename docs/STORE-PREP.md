# Hostylia v2 store preparation (App Store + Google Play)

Written 2026-12-08 for V2-PLAN §7 Phase 7. Every answer below is derived from the code on branch `v2` (paths
given) and, where noted, from a read-only check of the live project. **OWNER TODO** marks what code cannot
answer. Credentials never go into this file. Demo-account logins belong in App Store Connect / Play Console
only, and locally in the git-ignored `docs/TEST-ACCOUNTS.local.md`.

Related documents:
- `docs/V2-RELEASE.md`: runbook. Blockers R1–R5 apply here too.
- `docs/qa/V2-QA-MATRIX.md`: QA that must pass first.
- `docs/PLAY-CONSOLE-SETUP.md` (user-owned): listing text. Its data-safety table and "Match `app.json`"
  line are out of date; use §2 below.
- `docs/ANDROID-LAUNCH-CHECKLIST.md` (user-owned).

App identity: name **Hostylia**, bundle id / package `com.hostylia.mobile`, EAS project
`c517d9ad-cd7b-42cf-8fd0-dcf4431c1792`, operator Jeevijay Technologies Private Limited, support
`team@hostylia.com`.

---

## 0. What the app actually collects (from the code)

This is the single source for both stores' forms.

| Data | Where in code | Required? | Leaves the device to |
|---|---|---|---|
| Phone number | Phone OTP login (`app/(auth)/login.tsx`, `send-phone-otp`); profiles | Required for OTP users | Supabase Auth; MSG91 (SMS delivery, server side) |
| Email address | Email login, profile edit | Required for staff; optional for others | Supabase |
| Name | Profile (`src/features/profile/model.ts` `fullName`) | Required | Supabase; Easebuzz when the user starts a payment (the server sends the payer's name, email and mobile number to create the checkout, `easebuzz-create-order`) |
| Date of birth, gender | Student profile (`personal` section) | Optional | Supabase |
| Blood group | Student profile (`bloodGroup`) | Optional | Supabase |
| Physical address (line, city, state, PIN) | Student profile `address`; guardian self-edit | Optional | Supabase. **The PIN code is also sent from the device to `https://api.postalpincode.in/pincode/`** to fill city and state. |
| Academic info (institute, course, year) | Student profile `academic` | Optional | Supabase |
| Emergency contact name and number | Student profile `emergency` | Optional | Supabase |
| Photos | Profile photo, complaint photos (max 3, ≤ 2 MB), KYC photos (`expo-image-picker`, `expo-camera`) | Optional (KYC is required by the hostel) | Supabase Storage (private buckets) |
| Documents | KYC: AADHAAR, COLLEGE_ID, PHOTO, OTHER (`src/features/student/kyc/`, `expo-document-picker`) | Required by the hostel to unlock modules | Supabase Storage |
| User content | Complaints, comments, gate-pass requests, leave requests, notices (staff), support replies (admin) | Feature use | Supabase |
| In-app messages | Parent ↔ warden chat | Feature use | Supabase; a 120-character preview goes into push notifications (Expo → FCM / APNs) |
| Payments | Invoices, payments, refunds, deposits (amounts in paise) | Required to pay fees | Supabase. Card / UPI details are typed on **Easebuzz's** own payment page, shown in an in-app WebView (`src/features/fees/WebCheckoutModal.tsx`); the app and Hostylia's servers never receive them. There is no payment SDK in the app. |
| Identifiers | Supabase auth user id; Expo push token; a random installation UUID (`expo-crypto` `randomUUID`, `src/features/push/registration.ts`); platform, app version | Required for push | Supabase (`device_push_tokens`); Expo push service |
| Diagnostics | Sentry crashes, errors, 10% performance traces in production, navigation breadcrumbs; `user` reduced to `{ id }`; PII scrubbed (`src/lib/sentry-scrub.ts`); no screenshots or view hierarchy | Always on when a DSN is set | Sentry |
| Biometrics | Face ID / fingerprint via the OS (`expo-local-authentication`) | Optional | **Nothing.** The app only gets pass / fail. |
| Location, contacts, microphone, calendar, browsing, advertising ID | none: no location or contacts module; microphone and storage permissions are blocked in `app.config.ts` | — | — |

Tracking: none. `ios.privacyManifests.NSPrivacyTracking` is false; there are no ads, no product analytics (V16)
and no cross-app tracking.

---

## 1. Apple: TestFlight → App Store review

### 1.1 Prerequisites

- App Store Connect record for `com.hostylia.mobile`, and `submit.production.ios.ascAppId` (numeric) in
  `eas.json` (runbook §5.4).
- APNs key in EAS credentials (`docs/PUSH-SETUP.md` §3).
- Build with the iOS 26 SDK. The EAS `latest` image is used for every profile; **OWNER TODO:** confirm it is
  Xcode 26.
- iPhone only (`ios.supportsTablet: false`). Decide this **before the first submission**: Apple does not allow
  dropping iPad support later. The app still runs on iPad in compatibility mode, so check it (QA D10).
- Export compliance: `ios.config.usesNonExemptEncryption: false` (HTTPS only), so no annual self-classification
  is needed.
- Sign in with Apple: **not required** (Guideline 4.8). The app has no third-party or social login; Google
  sign-in was removed (V5).

### 1.2 Demo accounts (what is needed, never the credentials)

Reviewers cannot receive Indian SMS OTPs. Every demo account must therefore have an **email + password** login;
the login screen has a Phone | Email switch for every role.

Create them in a **dedicated demo tenant** with fake data. Never use real students, and especially not minors.

| Account | Must have, so the reviewer sees a working app |
|---|---|
| Student | Admission complete, KYC VERIFIED (otherwise every module stays locked), agreement signed, an allocated bed, a few invoices (all paid, plus at most one ₹1 invoice; see the payments note), a gate pass history, a complaint with a photo, notices |
| Parent | Linked to the demo student with portal access on and `can_view_gate_events`, `can_pay_fees`, `can_view_notices`, `can_view_attendance`, `can_create_complaints` on; an open chat thread |
| Warden | Active assignment on the demo property with gate, complaints and students permissions; pending gate passes to approve |
| Hostel Admin | Tenant-wide or demo-property admin; at least one pending refund raised by **another** user (maker-checker), KYC queue items, complaints |
| Accountant | Demo property; payments, invoices and refunds to browse (read-only portal) |

Optional: a Super Admin, only to show the web hand-off; you can mention it in the notes instead.

Put the logins in App Store Connect → App Review Information → Sign-in required. Also prepare a phone number
for the notes ("Phone login sends an SMS OTP to Indian numbers; please use the Email tab").

Supabase Auth test phone numbers with a fixed OTP are an alternative. They live in the Supabase dashboard, are
not in the repo, and must be removed after review.

### 1.3 Review notes (draft)

> Hostylia is the mobile app for residents, parents and staff of hostels and PGs that use the Hostylia platform.
> Accounts are created by the hostel (there is no sign-up in the app); an unknown number sees an "Access pending"
> screen. Please sign in with the demo accounts on the **Email** tab. Phone sign-in uses an SMS one-time code to
> Indian mobile numbers.
>
> Roles: Student, Parent, Warden, Hostel Admin and Accountant (read-only) each have their own tabs. Super Admin
> tools are web-only, so that role sees a "Continue on web" screen.
>
> Payments: students and parents pay hostel rent and deposits (real-world accommodation services, Guideline
> 3.1.5(a)) through the payment gateway Easebuzz, whose payment page opens inside the app. Payments are live. The demo student has no unpaid invoice except one ₹1 invoice;
> please do not pay it, or we refund it.
>
> Camera: staff scan gate-pass QR codes; everyone can take profile, KYC and complaint photos.
> Notifications: gate, fee, complaint, notice and chat alerts.
>
> Account deletion: Profile & Settings → Delete account (also on the sign-in screen footer).

Adjust the last line once §1.5 is resolved.

### 1.4 App Privacy ("nutrition labels")

Derived from §0. Every item below is **linked to the user**, **not used for tracking**, and its purpose is **App
Functionality** unless noted.

| Apple category | Data type | Declare? | Notes |
|---|---|---|---|
| Contact Info | Name, Email Address, Phone Number, Physical Address | Yes | Address is optional (student and guardian profile) |
| Health & Fitness | Health | **OWNER decision** | Only the optional blood-group field. Declare "Health", or remove the field from the app. |
| Financial Info | Payment Info | No | Typed on Easebuzz's payment page (WebView); Hostylia never has access (Apple's payment-service exemption). **OWNER decision:** confirm this answer, because the page opens inside the app |
| Purchases | Purchase History | Yes | Fee invoices and payments |
| User Content | Photos or Videos | Yes | Profile, complaint and KYC photos |
| User Content | Emails or Text Messages | Yes | In-app parent ↔ warden chat |
| User Content | Customer Support | Yes | Admin support-ticket replies; complaints |
| User Content | Other User Content | Yes | Complaints, gate-pass and leave requests, KYC documents (government ID) |
| Identifiers | User ID | Yes | Supabase user id (also attached to Sentry events) |
| Identifiers | Device ID | Yes (conservative) | Installation UUID and push token, stored with the user |
| Diagnostics | Crash Data, Performance Data, Other Diagnostic Data | Yes | Sentry; linked, because events carry the user id |
| Other Data | Other Data Types | Yes | Date of birth, gender, academic info, emergency contact |
| Location, Contacts, Browsing / Search History, Usage Data, Sensitive Info, Body | — | No | Not collected. Face ID data never reaches the app. |

Also check the archive's privacy report: download the IPA from EAS, then Xcode → Organizer → Generate Privacy
Report. It shows that the third-party SDKs (Sentry, Expo modules) declare manifests consistent with this table.
There is no payment SDK in the app, so none needs a manifest.

The app's own manifest (`app.config.ts` `privacyManifests`) declares these required-reason APIs:
- UserDefaults `CA92.1`;
- FileTimestamp `C617.1`;
- SystemBootTime `35F9.1`;
- DiskSpace `E174.1`.

### 1.5 Account deletion: honest status

- **In the app:** "Delete account" appears in Profile & Settings (`src/features/shell/ProfileSettingsSheet.tsx`)
  and the auth footer (`src/components/LegalLinks.tsx`). It shows an explanation, then "How to delete" (opens
  `https://hostylia.com/account-deletion`, which redirects to `www`) or "Email support" (mailto
  `team@hostylia.com`, subject prefilled). The button was "Open web form" until 2026-12-08.
- **On the web:** `/account-deletion` is an information page. It has **no form**: it asks the user to email from
  the login phone or email. It promises verification and completion within 30 days, and it explains that hostel
  operators keep statutory records.
  - Since 2026-12-08 the page names the app on Android **and iPhone / iPad** and describes the in-app path.
  - There is no deletion endpoint or table: `privacy_requests` does not exist in the live DB (2026-12-08).
- **Risk.** Apple 5.1.1(v): an app that lets users create an account must let them **initiate deletion in the
  app**. A website link is acceptable if the website completes the process, but an email-only process is meant
  for highly regulated industries. Phone OTP with an unknown number creates an Auth account, so the rule applies.
  (The inaccurate "Open web form" label is fixed.)
- **Recommendation**, in order of preference:
  1. A real in-app request: a `privacy_requests` table plus an Edge Function that records an authenticated
     deletion request and confirms it on screen. Staff then process it within 30 days. This needs a migration and
     an RLS test pair.
  2. Or a web form at `/account-deletion` that a signed-in user can submit.
  3. At minimum (**done 2026-12-08**): the app button reads "How to delete" and the web page names iOS. Still to do
     for this option: explain the verified email process in the review notes. Expect a possible rejection.

### 1.6 Store listing assets

- Screenshots: iPhone 6.9" (and 6.5" if App Store Connect asks). No iPad set, because the app is iPhone-only.
- Privacy Policy URL `https://hostylia.com/privacy`; Support URL `https://hostylia.com/contact`.
- Age rating questionnaire: **OWNER TODO.** Users include minors (coaching students). There is no user-to-public
  content, but there is chat with hostel staff.
- Category: Education or Lifestyle (owner choice).

### 1.7 Flow

1. `eas build --profile production --platform ios`, then `eas submit -p ios --profile production`. The build
   appears in TestFlight.
2. **Internal testing** (App Store Connect users): run the QA matrix production smoke.
3. **External testing** (pilot hostel staff and families): needs Beta App Review. It uses the same review notes
   and demo accounts.
4. Submit for App Review with phased release **on** (it can be paused; see runbook §7).

---

## 2. Google Play: internal → closed → production

### 2.1 Technical facts (from `app.config.ts` and installed library manifests)

- `compileSdkVersion` / `targetSdkVersion` **36** (Android 16), `minSdkVersion` 24. **OWNER TODO:** confirm in
  Play Console that 36 meets the target-API rule on the submission date.
- R8 minify and resource shrinking are on, `usesCleartextTraffic: false`,
  `allowBackup: false`.
- No https App Links (no `autoVerify` intent filters), only the `hostylia://` scheme.
- Permissions in the merged manifest:

  | Source | Permissions |
  |---|---|
  | App config | `INTERNET`, `CAMERA` |
  | `expo-notifications` | `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED` |
  | Prebuild | `VIBRATE` |
  | `expo-local-authentication` | `USE_BIOMETRIC`, `USE_FINGERPRINT` |
  | Sentry | `ACCESS_NETWORK_STATE` |
  | **Removed** (`tools:node="remove"`) | `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `READ_MEDIA_AUDIO`, `READ_MEDIA_VIDEO`, `RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW` |

  There is no `READ_MEDIA_IMAGES`: the photo picker is used, so **no "Photo and video permissions"
  declaration** is needed.
- **OWNER TODO:** confirm on the built AAB with `bundletool dump manifest --bundle <file>.aab`. Firebase
  is merged at build time. Check there is no `READ_SMS` / `RECEIVE_SMS`, no location,
  no `com.google.android.gms.permission.AD_ID` and no foreground service. If any appears, the declarations change.
- Notification permission: Android 13+ asks only after the in-app priming sheet ("Turn on"). Android 12 and
  below get notifications without a prompt. Six channels (Gate, Fees, Complaints, Notices, Chat, General) are
  created at startup.

### 2.2 Data safety form (answers)

- Does the app collect or share user data? **Yes.**
- Is all data encrypted in transit? **Yes** (HTTPS only; cleartext disabled).
- Can users request deletion? **Yes**, URL `https://hostylia.com/account-deletion`. This answer is only accurate
  once §1.5 is improved; today it is an email process.
- **Shared:** no. Supabase, MSG91, Easebuzz, Sentry, Expo / FCM, Resend and Twilio act as service providers
  processing on Hostylia's behalf, which Play does not count as sharing. **OWNER decision** on
  `api.postalpincode.in`: the device sends only a PIN code. Either treat it as not personal on its own, or move
  the lookup server-side.

| Play category | Data type | Collected | Optional? | Purposes |
|---|---|---|---|---|
| Personal info | Name | Yes | Required | App functionality, Account management |
| Personal info | Email address | Yes | Required for staff, optional otherwise | App functionality, Account management |
| Personal info | User IDs | Yes | Required | App functionality, Account management |
| Personal info | Address | Yes | Optional | App functionality |
| Personal info | Phone number | Yes | Required for phone login | App functionality, Account management, Fraud prevention / security (OTP rate limits) |
| Personal info | Other info (date of birth, gender, academic, emergency contact) | Yes | Optional | App functionality |
| Health and fitness | Health info (blood group) | Yes, **or remove the field** | Optional | App functionality |
| Financial info | Purchase history | Yes | Required for payers | App functionality |
| Financial info | User payment info | **OWNER TODO** | — | Typed on Easebuzz's payment page, which opens in a WebView inside the app; Hostylia never receives it. Decide whether to declare it: check Google's rule for payment pages in a WebView and Easebuzz's own guidance |
| Messages | Other in-app messages | Yes | Optional (feature) | App functionality |
| Photos and videos | Photos | Yes | Optional | App functionality |
| Files and docs | Files and docs (KYC) | Yes | Required by the hostel | App functionality |
| App activity | Other user-generated content | Yes | Optional (feature) | App functionality |
| App info and performance | Crash logs, Diagnostics | Yes | Required (no in-app toggle) | App functionality (stability) |
| Device or other IDs | Device or other IDs | Yes | Required for push | App functionality |
| Location, Contacts, Calendar, Audio, Web browsing, App interactions, Installed apps | — | No | — | — |

QR tokens scanned by staff are processed **ephemerally**: they are validated server-side and never stored by
the app.

### 2.3 Other Play Console declarations (all owner TODO, answers suggested)

| Section | Suggested answer |
|---|---|
| App access | "All functionality requires login". Give the demo accounts from §1.2 (email tab) in the Console only. The pre-launch report robot needs one too. |
| Ads | No ads. Advertising ID: not used (verify the merged manifest has no `AD_ID`). |
| Content rating | IARC questionnaire: utility / education; user communication with staff exists (chat). |
| Target audience | Users include 13–17-year-old students. Choose the age groups honestly. Selecting under-13 brings the Families policy. |
| Financial features | The app lets users pay a third party (hostel fees through Easebuzz). It offers no loans, banking or crypto. Answer the declaration accordingly. |
| Health apps | No health features (blood group is a profile field). |
| Government apps | No. |
| Data deletion | URL above; see §1.5. |
| Account type | If the developer account is a new **personal** account, Play requires 12+ closed testers for 14 days before production. An organisation account (Jeevijay Technologies) is exempt. **OWNER TODO:** check which applies. |

### 2.4 Release tracks

1. **Internal testing:** `eas build --profile production --platform android`, then `eas submit -p android
   --profile production` (`eas.json` sends it to `internal`). Needs the Play service-account key in EAS
   credentials. Run the QA matrix production smoke and `docs/DEVICE-QA-CHECKLIST.md`.
2. **Closed testing:** one pilot hostel (staff + a few families). Promote the same release in Play Console. Watch
   Sentry and Android vitals for at least a week.
3. **Production:** staged rollout (for example 10% → 50% → 100%). It can be halted (runbook §7). Update the
   Launch Approval table in `docs/ANDROID-LAUNCH-CHECKLIST.md`.

Versioning: EAS remote versions with `autoIncrement`. **OWNER TODO:**
- make sure the next `versionCode` is higher than any AAB already uploaded (the v1 production AAB in the
  ignored `dist-aab/`; never upload that file itself: it calls the deleted Razorpay function and cannot take a payment);
- decide whether the store version string should be `2.0.0`.

---

## 3. Still missing (owner)

| # | Item | Store | Blocking? |
|---|---|---|---|
| 1 | ~~`app.hostylia.com` does not resolve~~ Fixed in code 2026-12-08 (`WEB_APP_ORIGIN` = `www`); device re-test only | both | Re-test (runbook R1, QA J2 / J15) |
| 2 | ~~REL-1 copy, `ACCOUNT_AMBIGUOUS` mapping, 409 mapping~~ Done 2026-12-08 | both | No (runbook R2) |
| 3 | Real in-app / web account-deletion request (button wording and iOS mention done 2026-12-08) | Apple (5.1.1(v)) | Likely for Apple (runbook R3) |
| 4 | Demo tenant + five demo accounts, KYC verified, with data | both | Yes |
| 5 | App Store Connect record + numeric `ascAppId`; Play service-account key for `eas submit` | both | Yes |
| 6 | EAS env: Supabase URL / key, Sentry DSN / org / project / token, `GOOGLE_SERVICES_JSON` per environment; FCM v1 key; APNs key | both | Yes (production Android build fails without `GOOGLE_SERVICES_JSON`) |
| 7 | Blood-group field: declare Health, or remove it | both | Form accuracy |
| 8 | Payment info: decide the Play "User payment info" and Apple "Payment Info" answers for Easebuzz's page in an in-app WebView (no payment SDK since 2026-12-17) | both | Form accuracy |
| 9 | Merged-manifest check with bundletool (SMS, location, `AD_ID`) | Play | Form accuracy |
| 10 | Screenshots, feature graphic, 512 px icon, age rating, target audience, financial-features declaration | both | Yes |
| 11 | ~~`docs/PLAY-CONSOLE-SETUP.md` and `docs/ANDROID-LAUNCH-CHECKLIST.md` payment lines~~ Done 2026-12-26 (Easebuzz). The data-safety table there is still shorter than §2.2 here | Play | Docs only |
| 12 | Backend deployed and RLS suites green (runbook §2–§4) before any external tester | both | Yes |
