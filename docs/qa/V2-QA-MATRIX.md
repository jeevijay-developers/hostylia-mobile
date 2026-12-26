# Hostylia v2 QA matrix (Phase 7)

Written 2026-12-08 for V2-PLAN §7 Phase 7. It is the test plan for the v2 release; the runbook is
`docs/V2-RELEASE.md`. No JS test runner exists in this repo, so everything here is a manual device check or a
SQL run. Record results in a copy of the sign-off table (§9).

This file does not repeat other checklists. Run these too, and link the results:

- `docs/DEVICE-QA-CHECKLIST.md` (user-owned): Android pre-production smoke and TalkBack spot-check.
- `docs/DESIGN-REVIEW.md` (user-owned): visual review of the Phase 1 reference screens. Its Hindi lines are not
  applicable (D-EN).
- `docs/PUSH-SETUP.md` §5: push end-to-end checks per device.
- `docs/OBSERVABILITY.md` "Verifying on a device": Sentry.

**Real money warning.** Production `umznrrdqduynifpatslb` takes live payments (Easebuzz since 2026-12-17), and every
build (development, preview, production) points at it. Pay only minimum-amount invoices on demo accounts (§4).

**Test accounts.** Use the demo accounts described in `docs/STORE-PREP.md` §1.2. Credentials live only in the
git-ignored `docs/TEST-ACCOUNTS.local.md`; never copy them into this file, a ticket or a screenshot.

---

## 1. Builds and devices

**Build under test:** EAS `preview` (internal APK and ad hoc IPA). Before submission, repeat a smoke on the
`production` artifact: the Play internal-track AAB and TestFlight. Push needs a physical device and a build that
had `GOOGLE_SERVICES_JSON` (Android) and the APNs key (iOS).

| ID | Device class | OS | Theme | Text size | Notes |
|---|---|---|---|---|---|
| D1 | Recent iPhone (6.1"+) | **iOS 26** | light | default | Real Liquid Glass (NativeTabs, native headers) |
| D2 | Same or other iPhone | **iOS 26** | dark | **AX5 (largest accessibility size)** | Large fonts |
| D3 | iPhone | **iOS 18** | light + dark | default | Blur fallback |
| D4 | **iPhone SE (2nd / 3rd gen, 4.7")** | **iOS 17** | light | Larger text, one step above default | Small screen; floor check (deployment target is iOS 16.4) |
| D5 | Android, small screen (≤ 5.5", 720p) | **Android 10** (API 29) | light | default | Low-end, Material 3 bar |
| D6 | Android | **Android 11 / 12** (API 30–32) | dark | font 130% | App Links check (V2-PLAN §7) |
| D7 | Android | **Android 13** (API 33) | light | default | Runtime notification permission (POST_NOTIFICATIONS) |
| D8 | Android | **Android 14 / 15** (API 34–35) | dark | **font 200% + largest display size** | Large fonts, predictive back |
| D9 | Android (recommended) | **Android 16** (API 36) | light | default | `targetSdkVersion` is 36: edge-to-edge and predictive back are enforced |
| D10 | iPad (any) | iPadOS 17+ | light | default | iPhone-compatibility mode only (`supportsTablet: false`): launch and log in (App Review may use an iPad) |

English only (D-EN): there is no Hindi pass. §7.3 checks that the app stays English on a Hindi device.

---

## 2. Role × journey coverage

✔ = run it for this role. – = not applicable (the role has no such journey in v2). "web" = the role does it on
web (V2-PLAN §9). Run each ✔ cell on at least one iOS and one Android device. The full device sweep (§3) is
done for the journeys marked ★.

| Journey | Student | Warden | Hostel Admin | Accountant (read-only) | Parent | Super Admin |
|---|---|---|---|---|---|---|
| J1 ★ Login: phone OTP | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ (lands on web hand-off) |
| J2 ★ Login: email + password, forgot password | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| J3 Biometric unlock | ✔ | ✔ | ✔ | ✔ | ✔ | – |
| J4 Workspace switch | ✔ (multi-tenant) | ✔ | ✔ (+ property switch) | ✔ | ✔ (+ child switch) | – |
| J5 ★ Pay + receipt | ✔ | – (read-only dues; record cash only if granted) | record cash | – | ✔ (if `can_pay_fees`) | – |
| J6 ★ Gate pass request / decide / scan | request | decide + scan | decide + scan (Operations › Gate) | – | view, live status | – |
| J7 Complaint with photos | raise | triage | triage, assign, resolve, reopen | – | raise (B14) | – |
| J8 Parent live in / out | – | causes it (scan) | – | – | ✔ | – |
| J9 Chat | – | ✔ | – | – | ✔ | – |
| J10 Notices composer | read | compose | compose | read | read | – |
| J11 Refund request / approve (maker-checker) | request | – | approve / reject | view | – | – |
| J12 ★ Push permission + tap routing | ✔ | ✔ | ✔ | ✔ | ✔ | – |
| J13 Profile, settings, legal, deletion link | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| J14 ★ Logout | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| J15 Web hand-offs (R1) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| J16 Mess menu with feedback | rate | edit / delete | edit / delete | – | – | – |

---

## 3. Journeys and expected results

### J1. Login with phone OTP (`app/(auth)/login.tsx`, `otp.tsx`)

1. Enter a 10-digit Indian number and request the OTP. Expected:
   - an SMS arrives through MSG91;
   - the OTP screen shows a countdown that is **not** read aloud every second;
   - one announcement says when "Resend" is available (UX-3).
2. Enter a wrong code. Expected: an English error with no raw server text, and you stay on the OTP screen.
3. Enter the right code. Expected:
   - linked user: the role home of the resolved workspace (Student Home, Warden Brief, Admin Dashboard,
     Accountant Dashboard, Parent Home);
   - Super Admin: the web hand-off screen;
   - a number with no hostel link: **Access pending** (no sign-up in the app, V6).
4. Request OTPs quickly 6+ times for one number. Expected: a friendly "too many requests" message (`otp-hook:`
   bucket, 5 per 600 s). The app never shows a stack trace.
5. Release builds show no dev OTP stub or seeded-account list (`src/lib/dev-otp.ts`, `__DEV__` only).

### J2. Email + password and forgot password

1. Staff (warden, admin, accountant) and any user with a password: Email segment, then sign in. Expected: the same
   routing as J1 step 3.
2. Wrong password. Expected: an English error, no account enumeration.
3. "Forgot password". Expected:
   - an email arrives;
   - its link opens the **web** reset page in the browser, never the app;
   - after the reset, the app signs in with the new password.
   - the `redirectTo` is `https://www.hostylia.com/reset-password` (R1 fixed in code: `WEB_APP_ORIGIN` is `www`);
     a build made before that fix still uses the dead `app.hostylia.com`.
4. A first login as an invited warden activates the invite (S4 `fn_activate_my_invites`) and lands on the Brief,
   not on Access pending.

### J3. Biometric unlock (`src/features/auth/biometric.ts`)

1. Profile & Settings → turn on Face ID / fingerprint. Kill the app, then reopen. Expected:
   - the lock covers the app until the OS prompt succeeds;
   - passcode fallback works;
   - nothing routes behind the lock, including a push tap (PushBindings waits for `unlocked`).
2. Remove the device enrolment, then reopen. Expected: the setting turns itself off and the app opens normally.

### J4. Workspace switch (`WorkspaceSwitcher` in Profile & Settings)

1. With an account holding one role in one tenant: the switcher is **not shown** (V15).
2. With two roles or tenants: switch. Expected:
   - the new role's tab shell, with one tab bar;
   - data refetches for the new tenant / property;
   - the notification tray is **kept** (same person);
   - private device files (exports, receipt copies) are cleared.
3. Admin: switch property → the dashboard numbers change. Parent: switch child → every tab follows the child.

### J5. Student pay + receipt (`student/(tabs)/fees`)

Use only a minimum-amount invoice on a demo account (§4).

1. Open an unpaid invoice → Pay. Expected: the Easebuzz payment page opens inside the app. Choosing a UPI app
   on it opens that app, and returning brings back the payment page.
2. Complete the payment. Expected:
   - "Confirming" state; never "Paid" from the checkout callback alone;
   - the status becomes Paid only after the webhook row exists;
   - the slow path shows "Still confirming".
3. Cancel the checkout. Expected: no payment row, and the invoice stays unpaid.
4. Receipt. Expected: rendered on the device (`expo-print`) and shareable; it never calls `generate-receipt`.
   With B24 live, the student and fee-viewing parents get a "Payment received" notification.
5. Parent with `can_pay_fees`: the same flow from Parent › Fees. Parent without it: no Pay button.
6. Warden with `payments_create` / Admin: "Record cash" on a student (B12). Expected:
   - an intent key is used (a double tap or retry records once);
   - a receipt is generated;
   - a default warden sees no money actions (V13).

### J6. Gate pass request, decide, scan

1. Student: Gate Pass → New (`?new=1`) → submit. Expected:
   - status `PENDING_WARDEN` (never PENDING_PARENT);
   - wardens of the property get "New gate pass request";
   - admins get it only on fallback or opt-in (D-ADMIN-GATE).
2. Warden: Gate › Approvals. **Reject** requires a reason. **Approve**. Expected:
   - the student gets a "Gate pass approved / rejected" push on the Gate channel;
   - linked parents with `can_view_gate_events` get it too (B1.1).
3. Student opens the pass. Expected: a QR code is shown.
4. Warden: Scan → OUT. Expected:
   - the pass becomes ACTIVE;
   - the parent gets "{name} left the hostel" (J8).
5. Scan OUT again. Expected: "already out" (`GATE_PASS_ALREADY_OUT`); no second event.
6. Scan with an expired QR on OUT. Expected: refused. The camera-permission screen scrolls on small screens and
   at large fonts (UX-9).
7. Scan IN after `expected_in_at`. Expected:
   - the event is marked late;
   - wardens get `LATE_ENTRY`;
   - the parent gets the late return;
   - the guardian late SMS is sent once.
8. Leave a pass pending for more than 30 minutes (or the property threshold). Expected: admins get one
   `GATE_PASS_ESCALATED`, which disappears from unread once the pass is decided.

### J7. Complaint with photos

1. Student: Complaints → New → category, text, **up to 3 photos** (camera or library; JPG / PNG / WebP, compressed
   under the 2 MB bucket limit). Expected:
   - a 4th photo cannot be added;
   - submit shows success;
   - staff see the photos in the detail (V14).
2. Turn on airplane mode right after submit, so the first photo upload fails. Expected: the complaint is
   discarded (B10) and the user can retry without leaving a duplicate.
3. Parent (B14): raise a complaint with photos for the linked child. Parent detail shows the student's and the
   parent's photos.
4. Admin: assign a warden (assignee names come from `fn_property_staff_directory`), resolve with a summary of at
   least 3 characters, reopen. The warden can move IN_PROGRESS → RESOLVED only. The student gets the update push.

### J8. Parent live in / out (`parent/(tabs)/home`, Gate Pass tab)

1. A parent of a student with `can_view_gate_events`, while J6 step 4 runs. Expected:
   - Home live status flips to Out within seconds (realtime);
   - a push "{name} left the hostel".
2. Scan IN. Expected: status In; a push. A late IN says late.
3. Parent with portal access switched **off** (link or account) by the admin on web. Expected:
   - no gate push, no in-app row;
   - after a refresh the child is no longer readable (Access pending if no other child).

### J9. Chat (`parent/(tabs)/chat`, `warden/(tabs)/brief/messages`)

1. Parent opens Chat. Expected: `open-parent-chat` (B8) opens or creates the conversation with the hostel.
2. Send a message. Expected:
   - the warden gets a push titled with the parent's name and a 120-character preview;
   - with the thread already open, no banner.
3. Warden replies. Expected:
   - the parent gets the push, titled "{name} (Warden)";
   - unread badges clear on open;
   - the composer stays pinned above the keyboard.

### J10. Notices composer (`warden/(tabs)/brief/notice-compose`, `admin/(tabs)/operations/notice-compose`)

1. Compose with audience (ALL / STUDENTS / PARENTS / WARDENS / ACCOUNTANTS / CUSTOM by block or student),
   channels, priority, expiry and schedule. Publish now. Expected:
   - `publish-notice` publishes once, even on a double tap (idempotency key);
   - recipients get `NOTICE_BROADCAST`, which opens the notice.
2. Audience check (B13):
   - a student sees ALL / STUDENTS notices and CUSTOM notices addressed to them, for their own property only;
   - a parent sees ALL / PARENTS;
   - a student does **not** see a PARENTS or WARDENS notice.
3. Archive, restore, cancel a scheduled notice, delete. Each action follows web's phase rules.

### J11. Refund request and approve (maker-checker)

1. Student: Fees → payment → Request refund (amount, reason). Expected:
   - only own captured payments are offered (B20);
   - a retry does not create a second refund (B24 `client_request_id`).
2. Hostel Admin: Approvals → refund detail → Approve or Reject. Expected:
   - a reason of **at least 3 characters is required for both** (B21);
   - an admin who raised the refund sees "You raised this refund, so another admin must approve it." and cannot
     approve;
   - every decision is audited.
3. Accountant: the refund is visible, read-only, with the student shown by finance identity only (no phone or
   email, D-S3).
4. Payout happens on web only (Finance → Refunds, `easebuzz-refund`). While the gateway works on it, the app shows
   the refund as processing with the gateway state.

### J12. Push permission and tap routing

Run `docs/PUSH-SETUP.md` §5 in full on D1, D3, D7 and D8. In addition:

1. Fresh install, first sign-in. Expected:
   - the priming sheet appears once, and only when no other sheet is open;
   - "Not now" spends the slot.
   - Android 13+: the system prompt appears only after "Turn on" on the priming sheet. Android ≤ 12: no prompt.
2. Notification settings → "This device" reads Connected. Category switches are hidden until B23 is live; then
   they save without an optimistic flip. "Safety alerts · Always on" is locked.
3. Tap routing, background and cold start, for one event per role (contract §1.5):
   - student "Gate pass approved" → that pass;
   - warden "New gate pass request" → Approvals with the pass;
   - admin `GATE_PASS_ESCALATED` → Operations › Gate › Approvals (and the property switches first if needed);
   - parent `GATE_EVENT` → the child's gate activity;
   - accountant refund decision → the refund detail;
   - warden `KYC_SUBMITTED` → Students › KYC with that document's review sheet open (`?doc=`); a document
     already decided opens the viewer with "This document was already reviewed".
   Expected: **one** tab bar, and Back goes to the list, then Home (NAV-1/2). From KYC, Profile or a sheet the same
   applies.
4. Cold `hostylia://notifications`, signed in and signed out. Expected: signed out goes to the start screen;
   signed in shows a Close button with no history (NAV-3).

### J13. Profile, settings, legal links, account deletion

1. Profile & Settings opens from the avatar. Theme override (light / dark / system) also drives the native bars.
2. Terms, Privacy and Delete account open in the **browser**, never inside the app. On Android 10/11/12+,
   `adb shell pm get-app-links com.hostylia.mobile` lists no verified hostylia.com domain.
3. Delete account. Expected: the explanation Alert, then "How to delete" (opens `hostylia.com/account-deletion`,
   which names Android and iPhone / iPad) or "Email support" (opens a mail app, or shows the address when there is
   none). See `docs/STORE-PREP.md` §1.5 for the open issue (email-only process).
4. Parent and student profile regression (contract §6 item 17): each reads only their own guardian links.
   Guardian names and phones show for the right child.

### J14. Logout

1. Sign out from Profile & Settings. Expected:
   - you land on login, and Back cannot return into the app;
   - the `device_push_tokens` row is gone;
   - the tray holds no Hostylia notifications (SEC-2);
   - private files are cleared.
2. Sign out in airplane mode. Within a minute of reconnecting, pushes for that user stop (PUSH-SETUP §5).
3. Revoke the user's role on web while the app is open. Expected: on the next refresh the app shows the error or
   Access pending state with Retry and Sign out; no stale data remains.

### J15. Web hand-offs (R1)

Every "Continue on web" opens `https://www.hostylia.com/...` in the in-app browser and the page loads (sign in on
the web when asked):
1. Login "Apply to a hostel" → `/signup`. Super Admin "Open hostylia.com" → home.
2. Student: agreement gate "Continue on web", KYC web card (before B9), Fees "Open the website", refunds link.
3. Staff: Profile & Settings web modules (warden grants, accountant Tools), "Continue on web" in About, complaint
   "Open on web", refund queue / detail web buttons, Tier C "Coming soon" screens.
4. With no browser available (Android: disable Chrome and every Custom Tabs browser), each tap shows the toast
   "Couldn't open the web page. Try again." and nothing crashes.

### J16. Mess menu with feedback (V2-PLAN §1 #10)

1. Warden (or admin) publishes a menu for today. Edit and Delete work while nobody has rated it.
2. A student rates it (Mess tab). Expected on the staff card: the rating summary appears, Edit / Delete are
   disabled with the lock note "Students have already rated this menu, so it can't be changed." (as on web), and
   the feedback sheet lists the rating.
3. Race: open Edit on a second staff device, let a student rate, then save. Expected: the `staffMess.errors.locked`
   message (the DB feedback-lock trigger), no raw database text, the menu unchanged, and the card refreshes to the
   locked state.
4. Delete an unrated menu: it disappears from the planner and the week strip.

---

## 4. Easebuzz smoke scripts

Key facts:
- The merchant key and salt are Edge secrets (`EASEBUZZ_*`), never in the app. `EASEBUZZ_ENV` picks test or live.
- Production has been **live** on Easebuzz since 2026-12-17 (`EASEBUZZ_ENV=prod`), and the shared project must never
  be switched back to test.

### 4.1 Test-mode smoke (only on a separate staging project)

Run this only if the owner creates a staging Supabase project:
- the project has `EASEBUZZ_ENV=test` with the test key and salt, and the Easebuzz test dashboard's webhook reaches
  that project's `easebuzz-webhook` (without it, only `easebuzz-reconcile` records the payment);
- the v2 migrations and functions are applied there;
- a preview build points at it through `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the
  EAS preview environment.

1. Create an invoice for a staging demo student.
2. Pay with an Easebuzz **test** card or test UPI ID. Expected: "Confirming", then Paid. One `payments` row with
   `provider = 'easebuzz'`, `status = 'CAPTURED'`.
3. In the Easebuzz test dashboard, resend the same transaction webhook if the dashboard offers it.
   Expected: still exactly one payment row (dedupe on `webhook_events.event_id`).
4. Receipt renders and shares.
5. Fail a payment with a failure test card. Expected: no CAPTURED row; the invoice stays unpaid.

If no staging project exists, skip §4.1 and rely on §4.2 (V2-PLAN §7 option b).

### 4.2 Live smoke (production, minimum amount)

1. On web, as admin of a **demo** property: create a ₹1 invoice (100 paise) for the demo student.
2. On a `production` (or `preview`) build, sign in as that student and pay it with a real UPI app or card.
3. Expected in the app: "Confirming", then Paid, then a receipt that can be shared. Expected in the DB (read-only):

   ```sql
   select p.id, p.provider, p.status, p.amount_paise, p.provider_payment_ref, p.created_at
     from public.payments p
    where p.invoice_id = '<invoice id>' order by p.created_at;
   -- exactly 1 row, provider easebuzz, CAPTURED, 100

   select event_type, status, count(*) from public.webhook_events
    where provider = 'easebuzz' and event_id = '<provider_payment_ref>:transaction.success' group by 1, 2;
   -- one PROCESSED row (no row when easebuzz-reconcile recorded the payment before the webhook)
   ```

4. Duplicate webhook: Easebuzz dashboard → the transaction → resend the webhook (if offered). Re-run the queries.
   Expected: still one payment and one event row.
5. Refund it in Hostylia: raise the refund, approve it as a different admin, then process it on web (Finance →
   Refunds). Expected: Processing while Easebuzz works on it, then Processed.
   - Do not refund from the Easebuzz dashboard. Such a refund has no Hostylia `refunds` row: the invoice stays Paid
     and, once the 2026-12-26 backend is deployed, the payment is only flagged for review ("refunded outside
     Hostylia") for the admins.
   - Note the invoice number in the QA log, and keep demo tenants out of revenue reports.
6. Push / bell: the student (and a fee-viewing parent) gets "Payment received" once B24 is live.

---

## 5. RLS negative tests

### 5.1 SQL suites (local stack, never production)

The suites are psql scripts, not pgTAP, so use `psql`, not `supabase test db`:

```sh
# in hostylia-residence-hub, Docker + Supabase CLI installed
supabase start
supabase db reset          # all migrations incl. the 27 v2 files, then supabase/seed.sql
supabase status            # DB URL
psql "<db url>" -v ON_ERROR_STOP=1 -f supabase/tests/rls_tests.sql
psql "<db url>" -v ON_ERROR_STOP=1 -f supabase/tests/gate_pass_request_notification_tests.sql
for f in supabase/tests/*_tests.sql; do psql "<db url>" -v ON_ERROR_STOP=1 -f "$f" || break; done
```

Pass criteria:
- every assertion prints `OK [label]`;
- the run reaches the end without an `EXCEPTION`.

The v2 sections in `rls_tests.sql` are: B0, S4, B20, B13, B1–B3, B5, B7–B12, B14–B16, B18, B21, B22, D-ADMIN-GATE /
B23, Collab B24, S3 / B25, Collab review fixes, Phase 7 QA fixes. They cover:
- same-tenant allowed and cross-tenant denied;
- wrong property and wrong block denied;
- relationship-gated parent access;
- self-access;
- revoked and suspended access;
- anon denied.

They have so far run only on PGlite stubs, so **this is their first real run.** If a section fails, stop the
release and fix it with a new migration.

### 5.2 Device-level negative checks (production build, demo tenants)

| # | Try | Expected |
|---|---|---|
| N1 | Student A opens Student B's invoice / pass / complaint id via a crafted `hostylia://` link | "Not found"; no data |
| N2 | Warden scoped to block A searches for a block-B student | Not listed; the detail deep link shows "not found" |
| N3 | Finance-only Accountant opens a student | Name, admission number and stay terms only; no phone, email, guardian or KYC (D-S3) |
| N4 | Parent with `can_view_gate_events` off | No gate activity, no gate push |
| N5 | Parent whose link is unlinked on web | Child gone after refresh; chat and fees unavailable |
| N6 | Student opens Notices | No PARENTS / WARDENS / other-property notices (B13) |
| N7 | Revoked warden, app open | Next refresh shows the error / Access pending; no stale lists |
| N8 | Student taps "Request refund" on another student's payment id (crafted link) | Refused (`REFUND_PAYMENT_MISMATCH`), friendly copy |

---

## 6. Proof that simulation mode is OFF in production

Run read-only in the SQL editor before release, and again on release day:

```sql
-- 1. Effective value per tenant (the function easebuzz-create-order calls). Expect 0.
select count(*) as tenants_with_simulation
  from public.tenants t
 where (public.fn_effective_feature(t.id, 'payment_simulation_mode') ->> 'enabled')::boolean;

-- 2. Override rows, including expired ones (2026-12-08: one enabled row, expired 2026-12-02 10:32 UTC).
select tenant_id, enabled, expires_at, created_at from public.tenant_feature_overrides
 where feature_key = 'payment_simulation_mode';

-- 3. Plan defaults. Expect 0.
select count(*) from public.plan_features where feature_key = 'payment_simulation_mode' and enabled;

-- 4. No simulated payment after the release date. Expect 0. (3 older ones exist, the last 2026-12-02.)
select count(*) from public.payments where provider = 'simulated' and created_at >= '<release date>';
```

Result on 2026-12-08: query 1 = 0 of 12 tenants; query 3 = 0. The simulation is off because the only override has
expired. Recommended owner write: delete or disable that row.

Defence in depth (after §3 of the runbook): in live mode, `easebuzz-create-order` refuses simulation with `409`
"Payment simulation is not allowed with live payments." Device check: none needed while query 1 is 0. Mobile
shows "Online payment is not available right now" for it.

---

## 7. Cross-cutting passes

### 7.1 Accessibility

On D2 (VoiceOver) and D8 (TalkBack), run every ★ journey:
- every control has a label;
- tab bars are navigable;
- the OTP countdown is quiet (UX-3);
- loading skeletons are announced as busy (UX-10);
- the error screen's buttons are reachable (UX-4).

Also check:
- status always shows colour **and** an icon (paid / overdue, in / out, open / resolved);
- touch targets are at least 44 pt (legal links, step badges);
- with Reduce Motion on, nothing depends on animation.

Use `docs/DESIGN-REVIEW.md` "General, on every screen" as the visual checklist.

### 7.2 Dark mode

On D2, D3, D6 and D8 in dark mode:
- the splash uses the dark canvas;
- no white flashes between screens;
- sheets, toasts and frosted headers are legible;
- charts and status pills keep contrast;
- the theme override in Settings drives the native bars;
- the Easebuzz payment page is usable.

### 7.3 Language (D-EN)

Set the device language to Hindi (iOS Settings → Language, Android system language) and relaunch:
- the app, the permission prompts, the Android notification channel names and push texts all stay English;
- no Language row exists in Profile & Settings.

### 7.4 Large fonts and small screens

On D2 (AX5), D4 (SE) and D8 (200%):
- login, OTP, Access pending step badges, the tab bars (labels may truncate, never overlap), the finance lists,
  the gate approval sheet, the QR scanner permission screen and the crash screen scroll, and nothing is clipped;
- Pay and Approve buttons stay reachable above the keyboard and home indicator.

### 7.5 Offline and pull-to-refresh

1. Airplane mode. Expected:
   - an offline banner;
   - cached reads stay visible;
   - writes show English errors with Retry (D3).
2. Pull-to-refresh shows a spinner only for a user pull. Realtime and background refetches never show it or shift
   the iOS content (UX-2).

---

## 8. Plan §7 device-matrix additions

- iPad compatibility mode: launch and log in (D10).
- Android 10/11/12+: Terms, Privacy, Account deletion and the password-reset link open in the browser, and
  `pm get-app-links` lists no verified domain (J13).
- "Email support" opens a mail app or shows the address (J13 step 3).

---

## 9. Sign-off

| Field | Value |
|---|---|
| Build (profile, version, build number) | |
| Backend (last migration, capability count) | |
| Devices run (D1–D10) | |
| Journeys failed / blocked | |
| RLS suites (pass / fail, date) | |
| Live Easebuzz smoke (invoice number, payment id, refund id) | |
| Simulation proof (query 1 result, date) | |
| Tested by / date | |
| Ready for Play closed testing / TestFlight external? | Yes / No |
