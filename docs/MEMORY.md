# Hostylia Mobile — Memory (living ledger)

Update this file after meaningful work. It is the running status of the Expo app repo at `D:\Projects\Hostylia\hostylia-mobile`.

---

## Current status

| Pass | Status | Notes |
| --- | --- | --- |
| Docs (ARCHITECTURE, PRODUCT, RULES, SCHEMA, MEMORY) | **complete** | First pass written 2026-08-21 |
| Expo skeleton (Router shells, Uniwind/Tailwind v4, Query, Supabase SecureStore, i18n) | **complete** | NativeWind removed; Uniwind + HeroUI Native |
| Student features | **complete (live data)** | All 5 tabs wired to Supabase; agreement gate; QR |
| Parent features | partial | Shell + some screens; labels match web |
| Warden features | **redesigned (2026-08-25)** | Headerless shell, raised Attendance tab, light/dark/system theme, Brief→Reports supporting routes |

**Sibling web app:** `D:\Projects\Hostylia\hostylia-residence-hub` (read-only reference for this pass).

**Backend:** Same Supabase project as web. Publishable key + JWT + RLS only.

---

## Locked decisions

| ID | Decision | Why |
| --- | --- | --- |
| M1 | One Expo app; Student + Parent + Warden role shells after login | Mobile-first roles; Admin stays web |
| M2 | Separate git repo at `hostylia-mobile`, not inside Lovable web tree | Avoid Lovable/force-push conflicts; clear boundary |
| M3 | Expo + Expo Router + TypeScript; bun preferred | Native workflow; match web package manager habit |
| M4 | Uniwind + Tailwind v4 + HeroUI Native + Hostylia semantic tokens; Reanimated + Gesture Handler | Brand parity; HeroUI for form/UI primitives |
| M5 | TanStack Query; online-only; FlashList for long lists | Snappy revisits without offline complexity |
| M6 | Auth: phone OTP + email/password; SecureStore session | Match web Auth; secure persistence |
| M7 | No service-role in app; no TanStack Start server fns | Security + platform fit |
| M8 | Notifications v1 = in-app only | Defer OS push |
| M9 | Build order Student → Parent → Warden | Highest daily usage first |
| M10 | Thin SCHEMA.md pointing at web DB-SCHEMA.md | Single schema source of truth |
| M11 | Warden mobile chrome: profile avatar only (top-right); raised center Attendance; theme on Profile | Matches layout reference without adopting reference yellow |
| D-EN | English only (owner decision 2026-12-08): both apps and every notification/push; no Hindi, no language switcher, no saved language, no server-side push localization. Supersedes V2-PLAN D1 | Owner decision |

---

## Session log

### 2026-12-26, Easebuzz switch (2026-12-17) and payment / web parity pass (uncommitted; NOT built, NOT tested on a device)

**A new native build is required.** Every build from before commit `35d1305` opens Razorpay through an Edge Function
that no longer exists, so it cannot take a payment. That includes the AAB in `dist-aab/` (versionCode 2): never
upload it. OTA is off, so only a new store build reaches users. This pass ran type and script checks only.

**Gateway switch, 2026-12-17.** Owner decision: Easebuzz replaces Razorpay completely.
- Production is live (`EASEBUZZ_ENV=prod`); the `razorpay-*` functions and `RAZORPAY_*` secrets are deleted.
- Mobile commit `35d1305` removed `react-native-razorpay`, its types and its keep rules. Checkout is Easebuzz's
  hosted page in `react-native-webview` (`src/features/fees/WebCheckoutModal.tsx`), opened from
  `easebuzz-create-order`. The app holds no payment key; `EASEBUZZ_ENV` on the shared project decides test or live
  for every build.
- Older entries below that name Razorpay are history. They say Razorpay was live from 2026-09-16; web
  `docs/MEMORY.md` says it only ran in test mode. Not settled here: the owner can check the Razorpay dashboard.

**This pass, payer side** (`src/features/fees/`):
- After checkout the app waits for the `payments` row and meanwhile asks `easebuzz-reconcile`. The row is the only
  proof; the function's answer is a hint, and an error from it only means "keep waiting".
- Leaving the page is "closed", not "cancelled", because a UPI app may still finish the payment.
- The checkout in progress is kept in SecureStore (`pending-checkout.ts`: ids and amount, 30 minutes, cleared on
  sign-out), so it is checked again after the OS kills the app.

**This pass, staff, parent and shared:**
- Warden permission catalog has the 43 keys of web WFP1 (`20261212090000`): fee-template, invoice, payment view /
  edit / delete and refund keys, all off by default. `finance_any` follows web, and the warden Finance row opens
  `/warden/finance` on web. `payments_view` shows payment history and the deposit ledger on the student.
- Notifications: `PAYMENT_NEEDS_RECONCILIATION` and `PAYMENT_CAPTURE_ALERT` have labels and a warning icon. The
  second (super admins) opens nothing. Warden refund notifications open the Daily Brief or Refunds on web, by key.
- Payment detail shows why a payment needs review, in plain words (`invoice_not_payable`, `exceeds_balance`,
  `stale_order`, `activation_failed`, `refunded_outside_app`). The query reads only those metadata keys, no payer
  details.
- Refund detail explains a refund waiting for deposit clearance (done on web), the gateway state while it is
  processing, and the last error. The Pending list and its count now include refunds waiting for clearance.
- Student Home shows "Couldn't load" with a retry when the first read of the meal, gate pass or attendance fails,
  instead of an empty state.
- Parent and staff chat load 50 messages at a time, with "Load earlier messages".
- Docs: current-state docs now describe Easebuzz. Dated release records got a "superseded" note.

**Backend this build expects** (web repo, written 2026-12-26, not deployed when this was written): migrations
`20261226090000_easebuzz_reconcile.sql` and `20261226090100_refund_processing_permission.sql`, then
`easebuzz-create-order`, `easebuzz-webhook`, `easebuzz-refund`, `easebuzz-reconcile`, then web, then this app.
Without them the app still works; it only waits for the webhook as before.

**Checks:** `tsc --noEmit`, `check-i18n-keys.mjs` and `check-theme-tokens.mjs` pass.

**Next step (owner):**
1. Confirm web migration `20261212090000` is applied on production; until then the new Warden keys do nothing.
2. Deploy the backend above in that order.
3. Run `eas build --profile production --platform android` and upload that AAB (`docs/V2-RELEASE.md` §5, §6).
4. On a phone: one minimum-amount live payment through a UPI app, one with the payment page closed after approving,
   and one refund to the end (`docs/qa/V2-QA-MATRIX.md` §4.2).
5. Decide the store "payment info" answers for the WebView checkout (`docs/STORE-PREP.md` §2).

### 2026-12-19, Tab header without logo; Gate Pass button = blue QR disc

- `TabRootHeader` no longer shows the Hostylia lockup: the title (Home greeting / screen name) + subtitle take its top-left place, bell + avatar stay on the right, one row. Auth, startup, not-found,
  agreement gate and auth status screens still show the logo (they are centred branding, not a top-left mark).
- The raised centre Gate Pass tab uses `QrGlyph` (path from `assets/illustrations/qr-code-svgrepo-com.svg`, solid
  glyph in `LiquidGlass.tsx`), always a solid blue disc (`tabCenterFill` #0a6cff light / #2f80ff dark) with a white
  icon and label. `GateIcon` (arched gate) is still used by the Home quick action / Gate Pass cards.

### 2026-12-19, Light UI pass: flat buttons, type scale -20%, dead-code cleanup

- **Buttons are flat** (owner: lightweight app, no liquid glass on buttons). `GlowButton` is a solid fill (midpoint
  of the old aqua/brand gradient stops), no SVG gradient / sheen / glow shadow; `GlassCircleButton`, the tab-bar
  centre disc and `FrostPill` use `GlassChrome flat` / a plain fill + rim; `GlassHeroButton` lost its sheen and
  shadow. Cards, the tab bar capsule and the hero surface are unchanged. Tokens `buttonBrandGlow`, `buttonSheen`,
  `dangerGlow` removed (unused).
- **Type scale x0.8**: every literal `fontSize` / `lineHeight` in `app/` and `src/` (incl. `typography.ts` and the
  `--text-*` block in `global.css`, kept in sync for `check-theme-tokens`), plus the Tailwind default sizes
  (`--text-xs` ... `--text-4xl`, px, because HeroUI components use them). Smallest text is now 8.8 dp (caption2).
- **Bug fix**: Android notification channels were created with `sound: "default"`, which expo-notifications reads
  as a file name (error toast on every launch, silent channel). The key is omitted now. Android channel settings
  are fixed at creation, so existing installs keep the old channels until reinstall / clear data.
- **Cleanup**: removed unused `src/components/illustrations/*` (+ their colour tokens and hook), `ComingSoonScreen`,
  `lib/residences.ts`, `lib/msg91-templates.ts`, six unreferenced images, 22 unused exported helpers,
  `GlassDateField` / `GlassTimeField`, 9 unused locals / imports and 519 unused `en.json` strings (the
  `complaints|parentComplaints.status|hero|description.*` keys are built from a variable namespace: keep them).
- Verified: `tsc --noEmit --noUnusedLocals --noUnusedParameters` 0, `check-theme-tokens`, `check-i18n-keys` pass.
  Checked on the Android emulator as a Student (Home, Notifications, Fees, Pay sheet, Gate Pass, Complaints).
  Not exercised on a device: Parent, Warden, Accountant and Admin shells, and any write action.

### 2026-12-09, UI batch: gate pass manual code (GPM1) and no warden Staff section (backend in the web repo; NOT deployed)

- **GPM1:** the student gate pass shows the pass number and an 8-character manual code (`XXXX-XXXX`) with Copy
  buttons, issued with each QR by `fn_issue_gate_pass_codes`. The warden manual entry (`ManualScanSheet`) asks for
  pass number + code while `GPM1` is present (`gate-scan`, or `fn_scan_gate_pass_by_code` directly if the function
  is not redeployed), and keeps the old Pass ID + QR token form otherwise. Contract §GPM1.
- **Warden Staff roster removed** (owner: the only staff are Accountant and Warden): `staff` module is
  `roles: ["HOSTEL_ADMIN"]`; `app/warden/(tabs)/brief/staff.tsx`, its `Stack.Screen` and `wardenStack.staffRoster`
  deleted; warden `toStaffRoster` is a no-op. Admin roster unchanged.
- BED1 (bed re-allocation) is web-only. Release runbook now lists 38 migrations / 31 capability keys.
- Verified: `tsc` 0, `check-i18n-keys`, `check-theme-tokens` pass. Not checked on a device.

### 2026-12-09, Production readiness: app-active lifecycle, RT1 inbox, offline probe (mobile side; backend in the web repo; NOT deployed)
- **Why:** the production audit for 2-5k concurrent users (web repo docs/MEMORY.md, "Production readiness" entry) found that the app kept Realtime sockets, token refresh and polling running in the background (finding 17), every session held a `postgres_changes` subscription on `notifications` (finding 4), and OfflineBanner probed `/auth/v1/health` every 20 s without an apikey, so it got 401 and showed "offline" for everyone (finding 20).
- **App-active lifecycle (new `src/lib/app-active.ts`, installed once in `app/_layout.tsx` via `installAppLifecycle()`):**
  - TanStack `focusManager` follows `AppState` on native, so `refetchInterval` polls pause in the background (`refetchOnWindowFocus` stays false: no refetch storm on resume).
  - `supabase.auth.startAutoRefresh()` on active, `stopAutoRefresh()` otherwise (native only), re-checked after `auth.initialize()` so a launch into the background does not leave the ticker running.
  - `useAppActive()` / `useRealtimeGate(onResume)` with a 30 s grace (`APP_INACTIVE_GRACE_MS`). Every channel hook (notifications inbox, staff live, staff conversation, student attendance, complaints, complaint comments, gate passes, notices, fees confirmation, parent gate, parent chat thread and live) closes its channel after the grace and reopens it on resume with one catch-up refetch. Channels are never torn down with `disconnect()` / `removeAllChannels()`; realtime-js drops the idle socket itself.
  - `nextChannelSuffix()` makes every channel open use a unique topic, so a reopen on resume cannot be swallowed by a channel that is still leaving. New channel hooks must use `useRealtimeGate` and `nextChannelSuffix()`.
- **RT1 inbox (contract section "RT1"):** `useNotificationsRealtime` in `src/lib/notifications.ts` reads capability `RT1`; with it, `setAuth()` then the private topic `user:<uid>`, event `notification`, Zod-checked ids-only payload used only as a refetch hint (`op: UPDATE` refreshes the inbox, `op: INSERT` also that event type's domains). Without it, the `postgres_changes` fallback is narrowed to INSERT. One reference-counted channel per (mode, user), 1.5 s delayed release, 300 ms debounce. `RT1` added to `BackendCapabilityKey`.
- **`afterNotificationsDismissed(qc)`** (`src/lib/notifications.ts`): every local dismiss path (inbox screen, opening a notice, opening a support ticket, push tap) invalidates every notifications key, so the app icon badge (`unreadCount`) clears too in the INSERT-only fallback. A dismiss on another device shows only on the next refetch until RT1 is deployed.
- **OfflineBanner:** sends the publishable apikey and treats any HTTP response as online; probes on mount and on return from the background, then about every 120 s (± jitter) while online or with backoff (5-60 s) while offline, and stops in the background.
- **Already filtered (no change):** all 13 mobile `postgres_changes` call sites in `src/` are filtered (`src/features/staff/shared/live.tsx` binds several tables in one loop, all by `property_id`). Filters: `student_id`, `complaint_id` or `property_id`; `conversation_id=eq` / `conversation_id=in` (parent chat, staff `ConversationScreen`); `id=eq.<invoiceId>` (fees payment confirmation); `recipient_user_id=eq` (the notifications fallback). Findings 16 / 22 are web-only.
- **Complaints (CMP1) and Warden Cash collection (PRM1):** covered by the two entries below; no further mobile change in this pass. The classifier was tightened on the server only (finance words cap at MEDIUM, outages graded by scope); mobile has no copy of the rules.
- **Backend status:** web migrations `20261208092800` … `20261209090100` (36 pending in total, none applied; production's newest is `20261206100000`). Contract `docs/V2-BACKEND-CONTRACT.md` has new sections SEC-A, RLS-PERF, RT1, WQ1, EDGE-C, CMP1 and PRM1, plus §4 / §5.2 / §6 rows.
- **Verified:** mobile `tsc` 0; `check-i18n-keys` and `check-theme-tokens` pass; line endings kept per file. Not checked on a device.
- **Open / next:**
  - Device QA: background more than 30 s and check in the Realtime inspector that the socket closes and live updates resume; on the fallback path, "Mark all as read" clears the icon badge; the offline banner stays hidden on a working connection; a Razorpay / UPI app switch still confirms payment; a launch from a background push keeps the refresh ticker stopped.
  - Optional: install `@react-native-community/netinfo` (new native build) and wire OfflineBanner and TanStack `onlineManager` to it.
  - Optional: adopt `fn_my_conversations` for the staff inbox (each page of 20 still shares one 300-message window for unread counts and previews) and `fn_attendance_day_roster` (9 args) / `fn_attendance_daily_counts` for staff attendance, behind `PGRST202` fallbacks (contract section "WQ1").
  - Owner: after this build and the web build are live and older builds age out, drop `notifications` from the `supabase_realtime` publication (contract §6 item 18).

### 2026-12-09, Warden cash collection kept as an optional toggle, PRM1 amendment (backend in the web repo; NOT deployed)
- **Owner decision:** "keep wardens' cash collection as an optional toggle". PRM1 (staff permission
  catalog, web migration `20261209090100_staff_permission_catalog.sql`) now gives the Warden two finance
  keys, both off by default: `invoices_view` ("View dues") and `payments_create` ("Collect").
  `payments_create = true` requires `invoices_view = true` (DB 22023, hint `STAFF_PERMISSION_REQUIRES_KEY`).
  Nothing else in finance returns to the Warden (no `payments_view`, invoice writes, refunds, fee plans).
  Scope is the property, not the block. Wardens that held cash collection keep it through the data step.
- **Mobile changes:**
  - `src/features/permissions/staff-catalog.ts`: Warden defaults gain `invoices_view: false` and
    `payments_create: false` (same order as the DB catalog; 32 Warden keys).
  - `src/features/permissions/warden.ts`: synthetic `wardenCan(bag, "cash_collection")` = both keys.
  - `src/features/staff/students/model.ts`: a Warden with the toggle gets `canViewDues` and
    `canRecordPayment` (B12 `RecordPaymentSheet`, `canShareReceipt=false` because `payments_view` is never
    a Warden key; the receipt still reaches the student and guardians). `canViewPayments` stays false.
  - `src/features/staff/modules.ts`: the warden web row is now "Collect payments" -> web
    `/warden/invoices`, visible only with both keys (`en.json` `staff.webModules.finance` / `financeSub`
    text changed, keys unchanged). No new screen.
  - Docs: `V2-BACKEND-CONTRACT.md` B12 caller rule and receipt fallback note; `V2-PLAN.md` V13 row.
- **Verified:** mobile `tsc` 0, `check-i18n-keys` and `check-theme-tokens` pass. Catalog compared key by
  key with the DB migration (46 rows, same order and defaults).

### 2026-12-09, Complaints can't be edited once raised; priority is automatic, CMP1 (backend in the web repo; NOT deployed)
- **Owner decision:** after a complaint is raised, only its status and its assigned warden change. No one
  edits title, description, category, priority or place, and priority comes from the description.
- **Backend:** web migration `20261209090000_complaints_immutable_auto_priority.sql`, capability `CMP1`
  (contract B22 "CMP1 amendment"). The database refuses content changes for every role with
  `42501 COMPLAINT_IMMUTABLE` and sets priority on insert.
- **Mobile changes:**
  - Student and parent create forms: the priority picker (`PriorityChooser`) is gone. `PriorityAutoNote`
    says the priority is set automatically and the complaint can't be edited later. With `CMP1` it says
    "from your description", otherwise "from the category". The insert no longer sends `priority`.
    Before `CMP1`, the column default MEDIUM becomes the category default, as "Use category default" did.
  - `complaintFormSchema` has no `priority`. `adminComplaintEditSchema`, `isPriorityChoosable` and the
    staff edit draft / patch helpers are removed.
  - Staff: `ComplaintEditSheet` is deleted and `ComplaintsPermissions.canEdit` is removed.
    `AdminComplaintPatch` (db.pending.ts) only allows `status`, `resolution_summary` and `assigned_to`.
  - Staff detail: the actions sit in a bar pinned under the header, outside the scroll view, so they
    stay visible. The bar has Assign / Reassign warden (admin with B22) and Start working / Resolve /
    Reopen. The "Status" card keeps only the notes: outside block, no moves, closes automatically, and
    "Assign a warden on the web" without B22. The description card has a read-only lock note.
  - `statusTargets` no longer returns ASSIGNED, because assigning has its own action, as on web.
  - Staff list: every complaint still being worked on shows a visible Assign / Reassign button under
    its pills and also swipes to the same action (it was only unassigned ones, swipe only). Web's
    equivalent is the "Assign warden" row action that replaced Edit. The row hint names the assign
    action (`staffComplaints.list.rowHintAssign` / `rowHintAssignActions`).
  - Errors: `COMPLAINT_IMMUTABLE` maps to `staffComplaints.errors.immutable` and
    `complaints.errors.immutable`.
- **Verified:** mobile `tsc` 0, `check:i18n` and `check:tokens` pass.

### 2026-12-08, Legacy permission helpers made caller-only, BWR-6 (backend in the web repo; NOT deployed)
- **Web migration `20261208092700_private_role_helpers.sql`** (capability `BWR6`).
  - The 92 SECURITY DEFINER helpers that take a user id (`has_tenant_role`, `is_super_admin`, `can_view_*`, `is_guardian_of_student`, ...) move to an unexposed `private` schema. RLS policies follow them unchanged.
  - The public names become caller-only wrappers: a client may ask only about itself. Triggers, definer functions and service_role are unchanged.
  - Contract section "BWR-6"; release runbook row 29 (29 migrations, 25 capability rows).
- **Mobile change:** the complaint "resolved by" label (student, parent and staff detail) asked `is_super_admin(resolved_by)` about another user.
  - It now calls `fetchResolvedBySupport(complaintId, resolvedBy)` in `src/features/complaints/queries.ts`, which uses `fn_complaint_resolved_by_support` and falls back to the old call on `PGRST202`.
  - `useResolvedByLabel` takes the complaint id; the staff hook takes it too.
  - Every other mobile helper RPC already passes the signed-in user's own id.
- **Rule:** never call a `public` helper with another user's id; it now returns false / null for clients.
- **Verified:** mobile `tsc` 0.

### 2026-12-08, Phase 7 — the 7 rejected QA findings, resolved (backend in the web repo; NOT deployed)
- Count corrected: Phase 7 QA found 29 issues; 22 were fixed and 7 rejected. All 7 are now resolved.
- **BWR-1 / BWR-5:** web migration `20261208092600_revoked_roles_and_warden_guardian_scope.sql`.
  - A revoked role is always inactive (trigger).
  - Wardens see / edit guardians and links only for students of their own properties.
  - New RPC `fn_staff_upsert_guardian` keeps phone de-duplication tenant-wide.
  - Contract section "BWR-1 / BWR-5"; capability `BWR5`; release table row 28.
  - Mobile impact: none today (staff guardian edits use the B11 SECURITY DEFINER RPCs). A future mobile "save primary guardian by phone" must call `fn_staff_upsert_guardian`, never select `guardians` by phone.
- **BWR-4:** the notice helpers in `090200` take no user id any more (contract B13 updated).
- **BWR-3:** storage-level delete tests added.
- **REL-3:** decision, the store version stays `1.0.0` (V2-RELEASE §5.5). The owner runs `eas build:version:set -p android` only if an AAB was ever uploaded to a Play track.
- **REL-4:** `ascAppId` stays an owner step (§5.4); never commit a placeholder.
- **REL-7:** the inert `EXPO_PUBLIC_RAZORPAY_KEY_ID` line was removed from the local `.env` (git-ignored; nothing committed). `eas env:list` cleanup remains an owner TODO.

### 2026-12-08 — Phase 7 — completeness gaps: web origin (R1), REL-1 / SEC-1 mobile half (R2), deletion wording (R3), error copy, web hand-off toasts, warden KYC deep link, review-pending copy, cleanup (uncommitted, branch v2 + web feat/mobile-v2-backend)

**Closed in code.**
- **R1.** `src/lib/web-app.ts`: `WEB_APP_ORIGIN = "https://www.hostylia.com"`. Re-checked 2026-12-08: `app.hostylia.com` still NXDOMAIN; `www` serves `/`, `/signup`, `/login`, `/reset-password`, `/student/fees`, `/account-deletion` (200); `www` is the Auth `site_url` and on `additional_redirect_urls`, so the reset `redirectTo` is honoured. Super Admin button copy "Open hostylia.com". Needs a store build (OTA off).
- **R2.**
  - `fees/checkout.ts` `payErrorCode`: 409 "not allowed with live Razorpay keys" (REL-1) → `unavailable`; 409 "already has a simulated payment" → `paid`; any other 409 → `generic` (was: every 409 → "paid").
  - `fees.simulated.prodTitle` / `prodBody`: "Recorded as a test payment", no money charged, contact the office (the invoice IS settled by the simulated row, so "Payment not completed" was wrong).
  - `staff/students/mutations.ts`: `ACCOUNT_AMBIGUOUS` and `MEMBERSHIP_BLOCKED` (both returned by `post-login-link` confirm_admission) in `KNOWN_CODES` + en.json; `ACCOUNT_NOT_FOUND` copy asks for a sign-in and phone / email verification. `LinkAccountSheet` offers Continue on web for both (ambiguous hides Confirm: a retry gives the same answer).
- **R3 (minimum).** `LegalLinks` Alert button "Open web form" → "How to delete" (`legal.howToDelete`), body reworded. Web `src/routes/account-deletion.tsx` names Android and iPhone / iPad and describes the real in-app path. The real request flow stays an owner decision (V2-RELEASE R3, §8.3 C8).
- **Server text on screen (QA UX-1 leftovers).**
  - `studentActionError` no longer falls back to `error.message`. The live lifecycle RPCs (`fn_set_student_review_status`, `fn_staff_give_notice`, web `20261204090000`) raise hint-less plain text; `StudentLifecycleError` maps each known message to a code with en.json copy (`staffStudents.codes.REVIEW_FORBIDDEN … NOTICE_DATE_TOO_EARLY_ON`, the earliest date formatted as a calendar date). Unknown → offline / generic copy; every Students mutation reports unknown failures to Sentry in `onError`.
  - KYC decisions: `kycDecisionMessageKey` (staff/kyc/queries.ts) maps `fn_decide_kyc_document` messages (already reviewed / not authorized / not found / reason required) to en.json; KycQueueList and StudentKycSection no longer show `e.message`; unknown failures go to Sentry.
- **Web hand-offs.** New `src/hooks/use-open-web-page.ts` (`useOpenWebPage(url, onSettled?)`: `openBrowserAsync` + `common.webOpenFailed` toast + `finally`). Replaces every bare `void openBrowserAsync(...)` (login Apply, AgreementGate, ComingSoonScreen, ProfileSettingsSheet ×3, student KYC web card, fees Pay-on-website + `WebLinkButton`, refund detail / queue, staff complaint detail / list). The remaining direct calls already had `.catch`.
- **Warden KYC deep link.** `routing.ts` passes KYC_SUBMITTED `document_id` as `?doc=` to the warden Students tab (footnote ¹² updated); `StudentsScreen` reads `doc` (UUID only) and hands it to `KycQueueList focusDocumentId` / `onFocusHandled` (clears the param), as admin Approvals does.
- **D-TAKEOVER copy.** `linkAccount` returns `{ skipped, guardianReviewPending }`; the workspace store's `ready` state carries `guardianReviewPending`; Access pending shows an info Banner (ShieldCheck) "Your hostel is reviewing this sign-in" while an OPEN review exists (B24 returns it on every call, so Refresh clears it after RELINK / DISMISS).
- **Cleanup.** `@expo-google-fonts/fraunces` removed (`npx --yes bun@1 remove`; package.json + bun.lock lose only that package; no importer). `src/components/ui/BlurredOverlays.tsx` deleted (no importer; `expo-blur` stays for GlassSurface).

**Rejected after checking.**
- `is_student_kyc_verified` / `request_leave` "newest student row" (Phase 2 known issue): `uniq_students_profile` (live, read-only `pg_indexes`) is a global unique index on `students(profile_id)` where `deleted_at is null`; both functions filter `deleted_at is null`, so the newest row is the only row. No migration needed.
- "Migrate RoomAllocationSheet to Sheet": it already uses `Sheet` from `@/design`; it never imported BlurredOverlays (that file was simply dead).
- `app/+native-intent.tsx`: no https links are claimed (`app.config.ts`), so nothing to rewrite.
- Mess edit / delete with feedback (§1 #10): code is complete (Edit / Delete disabled with the lock note once rated; `messErrorKey` maps the trigger's message to `staffMess.errors.locked`). Only a device run is missing → new QA matrix J16.

**Docs.** `docs/V2-RELEASE.md` §0 R1 / R2 / R3 rows updated, new §8.3 (owner items C1–C9 + rejections); `docs/qa/V2-QA-MATRIX.md` J2 step 3, J12 warden KYC push, J13 deletion wording, new J15 (web hand-offs) and J16 (mess with feedback); `docs/STORE-PREP.md` §1.5 and §3 rows 1–3.

**Verification:** mobile `tsc --noEmit` exit 0; `check-theme-tokens` in sync; `check-i18n-keys` all resolve; android `expo export` OK (5592 modules, Hermes bundle; no fraunces asset). Web `tsc` = 15 pre-existing errors; eslint clean on `account-deletion.tsx`. No migration or Edge Function touched, so no deno check. No device run.

**Owner / next (V2-RELEASE §8.3):** device re-test of forgot password and every hand-off on the new origin (J2, J15); J16; deploy `090200` (S2) and `090700` (B9); decide the deletion flow (R3); confirm the v2.1 deferrals (`fn_attendance_day_roster`, escalation-minutes field, S6, `profiles.email` lookups, `fn_parent_child_kyc_verified`).

### 2026-12-08 — Phase 7 — v2 release package: runbook, QA matrix, store prep (docs only, uncommitted, branch v2)

**New files (no code edited):**
- `docs/V2-RELEASE.md`: the owner runbook, in order:
  - §0 blockers;
  - §1 what to commit in each repo, Lovable sync, no force-push;
  - §2 the 27 migrations in order (090000 … 092500), each with its live web behaviour change and a verify SELECT,
    a combined post-push check, and the release-day order of functions, web and DB;
  - §3 Edge Functions with `verify_jwt` and secret names, plus Vault / cron for push;
  - §4 SQL suites and type regeneration, and what stays in `db.pending.ts`;
  - §5 EAS env per environment;
  - §6 builds;
  - §7 rollback per layer;
  - §8 the 2026-12-08 decisions and a recommendation for each contract §6 open point.
- `docs/qa/V2-QA-MATRIX.md`:
  - a device matrix D1–D10 (iOS 26 / 18 / 17 incl. SE, Android 10–16, iPad compatibility);
  - a role × journey grid J1–J14 with expected results;
  - Razorpay test (staging only) and live smoke scripts;
  - simulation-off proof SQL;
  - RLS suite run instructions (psql, not pgTAP) and device negative checks N1–N8;
  - accessibility, dark, D-EN language, large-font and offline passes;
  - a sign-off table.
- `docs/STORE-PREP.md`:
  - an inventory of collected data, built from the code;
  - Apple: demo-account needs (no credentials), review notes, privacy labels, honest account-deletion status;
  - Play: target API and permissions (from `app.config.ts`, expo config introspect and library manifests),
    Data safety answers, declarations and tracks;
  - a "still missing" list.

**Facts found while writing (read-only checks, 2026-12-08):**
- **`app.hostylia.com` does not resolve** (NXDOMAIN). `WEB_APP_ORIGIN` in `src/lib/web-app.ts` uses it for
  forgot-password `redirectTo`, Apply and every "Continue on web". The web Auth redirect allow-list has no
  `app.hostylia.com` either, while `www.hostylia.com/reset-password` answers 200. Release blocker R1: fix DNS
  plus the redirect URL, or switch the origin to `www` (needs a store build; OTA is off).
- **Simulation mode is already off for all 12 tenants.** The one `payment_simulation_mode` override is
  `enabled = true` but expired 2026-12-02 10:32 UTC, and `fn_effective_feature` ignores expired rows; no plan
  enables it. This corrects the Phase 7 QA entry below, which read the row as active. Recommended: delete or
  disable the stale row anyway.
- `razorpay-refund` is committed on web `main` but **not deployed** (absent from the live function list). Web
  refund processing calls it.
- Mobile `checkout.ts` maps every 409 from `razorpay-create-order` to "paid", including the new REL-1 refusal.
- `privacy_requests` does not exist. `/account-deletion` on web is an email-only information page that mentions
  only the Android app, while the app's button says "Open web form". Phone OTP creates Auth users, so Apple
  5.1.1(v) applies (risk).
- Live DB unchanged:
  - last migration `20261206100000`, no v2 file applied, no `backend_capabilities`;
  - Vault holds `INTERNAL_FUNCTION_SECRET`;
  - `pg_cron`, `pg_net`, `pgcrypto` and `supabase_vault` are installed;
  - 9 pre-v2 cron jobs;
  - `check_rate_limit(text,integer,integer)` is still executable by anon.
- The SQL suites are psql scripts, not pgTAP, so `supabase test db` does not apply; the runbook uses
  `supabase db reset` plus `psql`.
- The iOS floor is 16.4 (expo-modules-core podspec).

**Verification:** documents only. No code, config, user-owned checklist or DB was changed. SQL was SELECT-only
through the Supabase MCP. A DNS lookup and three HEAD requests were made to the public hostylia domains.

**Next (owner):**
- R1 (web origin) and R2 (REL-1 copy, `ACCOUNT_AMBIGUOUS`, 409 mapping) before the store builds;
- decide R3 (account deletion);
- then follow `docs/V2-RELEASE.md` §1 → §8.

### 2026-12-08 — Phase 7 — QA fixes: Razorpay live status, Sentry preview env, shell navigation, root overlays, sign-out tray, deep-link ids, error copy, pull-to-refresh, a11y (uncommitted, branch v2)

Fixed 17 verified QA findings (REL-2/5/6, NAV-1/2/3, SEC-2/3, UX-1…10). None rejected; corrections to some proposed fixes are noted below.

**Release / docs.**
- **REL-2.** Production has been in Razorpay LIVE mode since 2026-09-16. A read-only SELECT on 2026-12-08 found 8 `payment_orders` idempotency keys ending `:live` (2026-09-16 → 2026-11-25) and none ending `:test`. V2-PLAN §7 runbook now opens with that status. Step 1 (test smoke) is struck: run it on a separate staging project, or rely on the live smoke. Step 2 is done. Step 4 says, present tense, that every build charges real money. `.env.example` says the same. The older Phase 7 entry and its "Deferred / next" line are corrected.
- **Simulation check (D11), owner action.** One tenant has `tenant_feature_overrides.payment_simulation_mode = true` (created 2026-11-25). `payments` has 3 `provider='simulated'` CAPTURED rows (2026-11-25 → 2026-12-02). Disable the override before release; it is recorded in V2-PLAN §7 step 5. Not changed here: live DB writes are out of scope.
- **REL-5.** `docs/OBSERVABILITY.md` now also creates `SENTRY_ORG`, `SENTRY_PROJECT` and `EXPO_PUBLIC_SENTRY_DSN` for the `preview` EAS environment, with an optional `development` set. It also says that an environment without the DSN builds with Sentry off, and that without org/project no source maps are uploaded. No code change.
- **REL-6.** `expo-localization` removed (`npx --yes bun@1 remove expo-localization`). `package.json` and `bun.lock` changed only by that package and `rtl-detect`. The `app.config.ts` comment is updated. **Needs fresh native builds** (dev client and store); an OTA update cannot remove it.

**Navigation (NAV-1, NAV-2).**
- New `src/lib/shell-navigation.ts`: `navigateInShell(container, href)` and `useShellNavigate()`. They dispatch the nested NAVIGATE that React Navigation's own deep linking builds (`getActionFromState`), targeted at the app root Stack (found under `__root` by `routeNames`), with `pop: true` on:
  - the role route, which pops `/notifications` and other root overlays;
  - `(tabs)`, which pops KYC, profile, the settings / switch-* / emergency sheets back to the ONE tab shell;
  - the leaf when it is the tab root `index`, or a list screen (no `id` param): the existing screen is reused with the new params and anything above it is popped.
  A detail (`?id=`) is still pushed. Checked against the installed expo-router 57 sources: the StackClient fork's NAVIGATE + `pop` uses `findLast` and keeps routes up to the match; `useNavigationBuilder` forwards `route.params.pop` to the child.
- It returns false for an href it cannot place (non-shell path, role route not mounted), and callers keep their old behaviour.
- Used by:
  - PushBindings `navigateTo`, which replaces the overlay-only pop;
  - the inbox `openTarget`;
  - staff-navigator tab-root intents: warden students / KYC / complaints / attendance / gate; admin students / KYC / leave review (Approvals) / Operations hub;
  - Admin Dashboard tab jumps; AdminFinanceProvider `toHome` / `toRefunds`; AccountantFinanceProvider tab-root intents; AccountantStudentScreen;
  - student Home (Fees, Gate Pass `?new=1`, Mess, Complaints `?new=1`) and complaint help shortcuts;
  - parent Home tab jumps, chat links from complaint / leave detail, the emergency sheet and the Profile & Settings sheet.
  The finding's `router.dismissTo` was not used: the TabRouter does not handle POP_TO across tabs.

**Root overlays (NAV-3).**
- New `src/features/shell/root-overlay.tsx` (`useRootOverlay`) and `HeaderCloseButton` (header.tsx). Used by `/notifications`, `/notification-settings`, `/change-password` and `/push-priming`.
- Signed out: `<Redirect href="/">`. `useWorkspace()` starts the pipeline on a cold deep link, so a missing session resolves to `signed_out`.
- `exit()` = `goBackOrReplace(role home or "/")`. A header Close appears only with no history. push-priming `close` and change-password success use `exit()`.
- No root `unstable_settings` anchor (it would loop Back into the shell after a deep link into a role). `+native-intent` not added.

**Security.**
- **SEC-2.** `registration.ts` `clearPresentedNotifications()` (`Notifications.dismissAllNotificationsAsync`, checked in the installed 57.0.26 .d.ts, best effort). Runs from `unregisterPushForLogout` and from `handlePushSignedOut` (covers revoked / expired sessions). Not on a workspace switch. PUSH-SETUP §5 has a new device check.
- **SEC-3.** The warden conversation route and RoomDetailScreen pass ids only when `isUuid`. ConversationScreen's realtime effect requires a UUID. `room.ts` `roomFolder` returns null unless tenant, property and room are all UUIDs. There is no admin conversation route.

**UX.**
- **UX-1.** New `src/lib/errors.ts` (`isNetworkError`, `userErrorKey`; finance/errors.ts reuses it) and `src/components/LoadErrorState.tsx` (localized description, Retry, Sentry capture of non-network failures). What now shows en.json copy instead of `error.message`:
  - login / OTP: `postLoginErrorKey` → `common.offline` or new `auth.errors.workspaceLoadFailed`, plus `reportAuthError`;
  - the finance detail / queue screens: `FinanceErrorState`, now with optional `onOpenWeb` and `where`;
  - attendance: `staffAttendance.loadErrorBody`;
  - KycQueueList, LeaveReviewList, StudentKycSection, StudentDetailScreen (section + screen), StudentEditScreen, StudentsScreen: `common.loadErrorBody`.
- **UX-2.** Fixed at the source instead of at 45+ call sites. `ScreenRefreshControl` (used by `Screen` and every list) shows the spinner only while a USER pull is in flight. It ends when `refreshing` goes true → false, or after 1 s if it never turned true. Background `isRefetching` (realtime, push, polling) no longer shows the spinner or shifts the iOS inset. Call sites are unchanged; local `isPulling` patterns still work.
- **UX-3.** The OTP countdown is no longer a live region. One announcement fires when resend unlocks (`auth.resendAvailable`), and the Resend button has a label and disabled state. The countdown was a TalkBack-only issue; the announcement covers both platforms.
- **UX-4.** RootErrorScreen content scrolls. Buttons are `min-h-12 py-3 px-4 flex-wrap`, labels are capped at 1.8, and the title at `maxFontScale.title1`.
- **UX-5.** AuthSteps digit capped at 1.6; the badge is `min-h-7 min-w-7 px-1.5`.
- **UX-6.** web-handoff "Open web app" `.catch` → `adminDashboard.webFailed` toast. Other uncaught web hand-offs were not changed (see deferred).
- **UX-7.** New `common.clearFilters`. "Clear filters" now appears on:
  - the finance no-match state: `FinanceListEmpty` / `FinancePagedList` `onClearFilters`, wired in Support, Invoices, Payments, Dues, Deposit-ledger picker and Accountant Students;
  - the attendance filtered empty state;
  - the student leave, parent leave and student gate-pass `noneForFilter` states, with new `noneForFilterBody` copy.
- **UX-8.** `claimPrimingSlot` split into `checkPrimingSlot` and `recordPrimingShown`. The slot is recorded right after `router.push`. If the host became ineligible during the SecureStore read, nothing is spent and the launch offer or moment is given back (a moment only when none is pending).
- **UX-9.** QrScannerModal permission state scrolls (ScrollView, EmptyState `flex-none`). Per the verify note, the buttons were never unreachable; the text was clipped.
- **UX-10.** Inbox skeleton wrapped in a labelled `progressbar` (busy).

**Verification:**
- mobile `tsc --noEmit` exit 0;
- `check-theme-tokens` in sync;
- `check-i18n-keys` all resolve;
- `expo export` android + ios OK, and the android bundle has no expo-localization;
- `expo-doctor` 21/21.
No device run (no runner); the NAV and a11y behaviour needs the device QA below.

**Owner actions / deferred:**
- Disable the tenant `payment_simulation_mode` override.
- Update the stale TEST mentions in the user-owned `docs/ANDROID-LAUNCH-CHECKLIST.md` (lines 5, 10, 92, 104, 181). Not edited here.
- Create the preview Sentry EAS env vars.
- Fresh native builds after REL-6.
- Device QA:
  - push tap from KYC, profile and every sheet: one tab bar, and Back reaches the list then Home;
  - Gate pass open → Brief → pending approvals: stack `[index, pass]`;
  - cold `hostylia://notifications` signed in and signed out;
  - sign-out tray;
  - AX5 / 200% on the crash screen and scanner permission;
  - pull vs background refresh.
- Not done (optional in the findings):
  - mutation-error toasts that still show server text (staff students `mutations.ts`, KYC / leave decisions, BedStatusSheet, RecordPaymentSheet, AgreementGate);
  - `.catch` toasts on the other web hand-offs (login, kyc, AgreementGate, ComingSoonScreen, ProfileSettingsSheet);
  - `app/+native-intent.tsx`.

### 2026-12-08, Collab — Review fixes: admin inbox property focus, D-TAKEOVER hardening, contract sync (uncommitted, branch v2 + web feat/mobile-v2-backend)

- Mobile: new `src/features/notifications/focus-property.ts` (`focusNotificationProperty`): a Hostel Admin opening a notification first switches the active admin property to the row's `property_id` (when readable) and waits a tick. Used by `PushBindings.routeInActiveWorkspace` (replaces its inline code) and now by the inbox `app/notifications.tsx` `onOpen`, so an escalated / fallback gate pass of another property no longer opens as "Pass not found" (web bell parity). `routing.ts` footnote 16 updated: B24 sends `SUBSCRIPTION_EXPIRING` / `_EXPIRED` (subscription_id, ADMIN) → Dashboard banner.
- Backend (web repo): `20261208092300_guardian_relink_guard.sql` (only the reviewed RELINK or an audited UNLINK can move `guardians.profile_id` from a user session; `GUARDIAN_RELINK_REVIEW_REQUIRED`); `092100` reviews scoped to admins who answer for the guardian (tenant-wide or a live child's property), DISMISS stands (no re-alert on every cold start), refund outcome `audience` ADMIN / ACCOUNTANT / WARDEN; `092000` suspended wardens skipped, opt-in report checks profile status, escalation retried when nobody could be told; `092200` `student_guardians` tenant-wide read = unrevoked admin / warden only. Web refund requests now idempotent (`client_request_id`), bell routes accountant refunds and pass-less LATE_ENTRY, review card live.
- Contract (`docs/V2-BACKEND-CONTRACT.md`): migration table (`092300`), B23 opt-in wording (not-suspended now true in SQL), recipients (every warden of the property, actor only decides fallback; LATE_ENTRY rule and null `gate_pass_id`), escalation no-recipient rule and `no_recipient` result, admin property focus on every entry point, B24 refund audience + web idempotency, D-TAKEOVER answering rule / DISMISS stands / relink guard, B25 `student_guardians`, §6 item 17 resolved. V2-PLAN D-TAKEOVER note updated.
- Verified: mobile `tsc` exit 0; `node scripts/check-theme-tokens.mjs` OK; web tsc = 15 pre-existing errors only; eslint clean on touched web files; SQL parsed with libpg-query (not executed).
- Known / next: deploy order 092000 → 092300; regenerate `db.types.ts`; RLS suites still to run on a real stack.

### 2026-12-08, Collab — S3: Accountant student finance directory (B25, D-S3; uncommitted, branch v2 + web feat/mobile-v2-backend)

**Decision implemented:** D-S3 (`docs/V2-PLAN.md` §2). Finance-only Accountants read no `students` / `guardians` / `student_guardians` rows once B25 is live; they get the finance identity (name, admission number, status, stay finance terms) through SECURITY DEFINER RPCs scoped to their properties. Accountants with an explicit student-facing module grant keep rows for that property only. Other roles unchanged.

- Backend (web repo): `20261208092200_accountant_student_finance_directory.sql`, capability `B25`; RLS tests section "S3 / B25". Contract §B25, §3, §4, §5.2, §6 items 16–17 updated; V2-PLAN S3 marked fixed.
- Mobile:
  - `src/lib/db.pending.ts`: `fetchStudentFinanceLabels`, `fetchStudentFinanceDirectory`, `fetchStudentFinanceCounts` (Zod, `callPendingRpc`); `backend-capabilities.ts` adds `B25`.
  - New `src/features/finance/student-labels.ts`: `studentLabelMap`, `fillStudentEmbeds` (fills only null embeds, so admins / wardens never make the extra call; NotDeployed → no labels).
  - Filled embeds: `finance/accountant/queries.ts` (recent payments / invoices), `finance/queries.ts` (transactions, dues, invoice list / detail / export, payment list / detail; name search falls back to the directory; ledger students on the directory with the old read as fallback), `finance/refunds/queries.ts` (queue and detail; the student actor stays unnamed for finance-only accountants), `fees/documents.ts` (PDF resident block from the label, no phone / email).
  - `finance/accountant/students.ts`: list / counts / one student on the B25 RPCs, the old direct read only on `NotDeployedError`.
- Verified: mobile `tsc` exit 0, theme tokens and i18n checks OK; web tsc = the 15 pre-existing errors.
- Known / next: deploy B25 after B24, regenerate `db.types.ts`; STUDENT / PARENT tenant-wide `student_guardians` link read left as is (contract §6 item 17).

### 2026-12-08 — Collab — Backend follow-ups + D-TAKEOVER (B24) and web on the shared v2 paths (uncommitted, branch v2 + web feat/mobile-v2-backend)

**Decision implemented:** D-TAKEOVER. A phone-OTP sign-in never re-links a guardian record already linked to another login. `fn_post_login_link` opens a `guardian_link_reviews` item, audits `GUARDIAN_LINK_CONFLICT` and notifies the property's Hostel Admins (`GUARDIAN_LINK_REVIEW`). Admins resolve on the web dashboard (RELINK / DISMISS, reason required, audited).

**Backend (web repo, migration `20261208092100_collab_backend_followups.sql`, capability `B24`; contract B24):**
- Recipient hygiene: `revoked_at IS NULL` + reachable profile on every staff recipient query; admin `COMPLAINT_RESOLVED` property-scoped; refund payloads carry `refund_id` / `student_id` / `audience`; auto-assign skips revoked / complaints-off wardens.
- `fn_property_staff_directory` (names for every staff member of the property), complaint status audit trigger, refund `client_request_id` + replay hint, `PAYMENT_RECEIVED` trigger (student + fee-viewing parents, account-level portal gate), daily plan-expiry scan to admins, `fn_attendance_day_roster`, realtime publication additions.
- `fn_approve_refund` (B21 file) writes the approve / reject audit row itself.
- FEE_REMINDER / NOTICE_BROADCAST payloads were already fixed in `091900` (no change).

**What changed (mobile):**
- `backend-capabilities.ts`: key `B24`.
- `db.pending.ts`: `fetchPropertyStaffDirectory`; `PostLoginLinkResult.guardianReviewPending`.
- Staff complaints `useAssignableWardens`: directory RPC first (every staff role, so wardens see assignee names), old admin-only reads as the pre-B24 fallback; admins / accountants are names only, never assign options.
- `staff/shared/live.tsx`: second realtime channel for the B24 tables (complaint comments, leave, documents, mess, rooms / beds, refunds, payments, visitors, allocations, staff roster), opened only when `B24` is available so an unpublished table can never break the core channel. Accountant portal listens to invoices + payments + refunds.
- Student complaint thread: listens on `complaint_comments` with B24; the 30 s poll remains only before it.
- `useRequestRefund`: one `client_request_id` per intent when B24 is live; the `REFUND_IDEMPOTENT_REPLAY` hint returns the existing refund.
- Inbox: `PAYMENT_RECEIVED` (success), `SUBSCRIPTION_EXPIRING` (warning), `SUBSCRIPTION_EXPIRED` (danger), `GUARDIAN_LINK_REVIEW` (warning) labelled in `en.json`; routing already covered them (`PAYMENT_*` → receipt, `SUBSCRIPTION_*` → admin dashboard, review → detail sheet).

**Web (same session, see web docs/MEMORY.md):** cash payment via `record-cash-payment` (B12, intent keys in both dialogs), gate decide via `fn_decide_gate_pass` (B2, reject asks for a reason), gate scan via `gate-scan` (B3), notice publish via `fn_publish_notice_now` (B7), post-login linking via `fn_post_login_link` (B5), receipts stop the duplicate in-app row (B24), bell routing for the new events, admin "Parent sign-ins to review" card, `any` / prettier lint errors fixed.

**Docs:** V2-BACKEND-CONTRACT (version note, §0.1 row + deploy order, §1.3 rows, new B24 section incl. the web-on-v2 table, §4 note, §5.2 B24 fallback, §6 points 12–15); V2-PLAN (D-TAKEOVER marked implemented, §6 B24 row, deploy order). Earlier deferred lines in this file are tagged "[Done 2026-12-08, Collab / B24 …]".

**Verified:** mobile `tsc --noEmit` exit 0; `check-theme-tokens` OK; `check-i18n-keys` OK (English only). Backend: PGlite harness applies 091500 + 092100 twice, 50 checks pass; SQL parse OK. Not deployed, not run on a device, `db.types.ts` not regenerated.

**Next:** deploy B24 after B23; regenerate types and drop the untyped wrappers; switch the roster screens to `fn_attendance_day_roster` with device QA; optional Access pending copy when `guardianReviewPending` is true.

### 2026-12-08 — Collab — D-ADMIN-GATE: notification preferences + admin gate alerts (uncommitted, branch v2 + web feat/mobile-v2-backend)

**Decision (binding, V2-PLAN §2):**
- Wardens act on gate passes and late returns.
- Hostel Admins get the same `GATE_PASS_REQUESTED` / `LATE_ENTRY` only when no warden can act for the property (fallback), plus one `GATE_PASS_ESCALATED` per pass still pending past the threshold (default 30 min, sooner near the out time).
- Admins may opt in to every request / late return.
- Everyone may mute phone push per category, but `GATE_EVENT` / `GATE_PASS_OVERDUE` / `GATE_PASS_ESCALATED` are never muted, and the inbox row always arrives.
- D-TAKEOVER (never silently re-link an already-linked guardian; staff review + audit) is recorded too, not implemented.

**What changed (mobile):**
- `src/lib/db.pending.ts`: B23 wrappers `getNotificationPreferences(tenantId)` / `updateNotificationPreferences(...)` (PGRST202 / 42883 → `NotDeployedError`, hand-written parser drops unknown categories) and `PUSH_CATEGORIES`. `backend-capabilities.ts` adds `"B23"`.
- `app/notification-settings.tsx`: new "Your choices" block between "What you'll get" and "Categories".
  - Admin-only "Gate alerts": two switches, plus a footer explaining the fallback and escalation.
  - "Phone alerts": six category switches, plus a locked "Safety alerts · Always on" row.
  - Saves on change with no optimistic update; the query key is `["notification-preferences", tenantId, userId]`.
  - Errors are mapped from `PREFS_*` hints.
  - Hidden while `B23` is missing or the RPC is not deployed (silent fallback).
- `value.ts`: Admin list now promises "Gate alerts with no warden" and "Gate passes waiting too long" (honest: not every request).
- `present.ts`: `GATE_PASS_ESCALATED` is a known type with danger tone, and the label "Gate pass waiting too long" is in `en.json`.
- `routing.ts`: table and footnote ¹³ now cover `GATE_PASS_ESCALATED`. No code change was needed: `GATE_PASS_*` → admin Operations › Gate › Approvals (`passId`). The gate channel comes from the existing `GATE_` prefix.
- `invalidateForNotificationEvent`: comment only. The existing `GATE_PASS_*` → "gate-passes" domain refresh already covers the staff approvals list.

**Docs:**
- V2-BACKEND-CONTRACT:
  - version note and §0.1 row for 092000;
  - §1.3 / §1.5 rows for the fallback, opt-in and escalation;
  - new **B23** section (schema, RPCs, error hints, JSON shape, recipient and escalation rules, push mutes, clients, tests);
  - §4 note, §5.2 B23 fallback, and §6 point 11.
- V2-PLAN: §2 owner decisions D-ADMIN-GATE + D-TAKEOVER, the §6 B23 row, and the deploy order.

**Web / backend (same session, see web docs/MEMORY.md):**
- Migration `20261208092000_notification_preferences_and_gate_escalation.sql` and its RLS tests.
- Web profile "Notifications" card on every role.
- New `/admin/gate` with `?passId=`, and bell routing for ADMIN gate rows.

**Verified:**
- mobile `tsc --noEmit` exit 0;
- `node scripts/check-theme-tokens.mjs` OK;
- `node scripts/check-i18n-keys.mjs`: 5431 keys resolve, English only.
- Not run on a device; backend not deployed.

**Next:**
- Deploy B23 after B16.
- Add a property setting UI for `gate_pass_escalation_minutes`.
- Delete the B23 wrappers once `db.types.ts` is regenerated.

### 2026-12-08 — Collab — D-EN: English only in both apps (uncommitted, branch v2 + web feat/mobile-v2-backend)

**What changed (mobile):**
- Deleted `src/i18n/hi.json` and `locales/hi.json` (Hindi iOS permission strings); `app.config.ts` drops the `locales` block and the `expo-localization` plugin (no extra CFBundleLocalizations). `src/i18n/index.ts` loads `en` only with a fixed `lng: "en"` (no `expo-localization` device detection).
- `src/i18n/preference.ts` is now `clearLegacyLanguagePreference()`: deletes the old `hostylia.locale` SecureStore key once per launch (fire-and-forget in `ThemeBootstrap`; the splash no longer waits on a language).
- Profile & Settings: Language row removed (Preferences = Theme only). Unused keys removed from `en.json`: `shell.settings.language`, `warden.profile.language`, `student.profileLanguage`, `profileLanguageHint`, `profileEnglish`, `profileHindi`.
- Formatting: `localeTag()` replaced by `APP_LOCALE = "en-IN"` in `src/lib/format.ts` (`useFormatters` no longer depends on i18n); all callers, the attendance/mess `useLocale()` hooks, gate-pass curfew text and the parent home attendance % use it. Date/time/time-only pickers are pinned to `en_IN`. `Eyebrow` always uses uppercase + tracking (Devanagari branch gone). Chart y-axis padding is the constant `COMPACT_AXIS_PAD_LEFT = 40` (was 60 for Hindi suffixes).
- Push: no re-register on language change (`languageChanged` listener and the `"locale"` sync reason removed); `p_locale` is always `"en"` (a registration stored by an older build with `hi` refreshes once). Android channels are created once per launch with English names (renames channels an older build created in Hindi).
- New `scripts/check-i18n-keys.mjs` (`check:i18n`): every literal `t()` / `i18n.t()` / `i18nKey` key must resolve in `en.json` (plural suffixes honoured, dynamic `${}` keys skipped) and no other locale file may exist in `src/i18n`. There was no en/hi parity script to convert.
- Comments that justified layout by "Hindi" now say long labels / large text. Docs: V2-PLAN (D1 struck through, new **D-EN** owner-decision block, Profile settings list, Phase 7 matrix), RULES §9, ARCHITECTURE (i18n row + tree), PRODUCT, OBSERVABILITY, PUSH-SETUP (Hindi push gap → not applicable), V2-BACKEND-CONTRACT (§1.4 language note, `locale` check, `p_locale` accepted but ignored → stored `'en'`).

**Web/backend (same step):** `fn_register_push_token` stores `'en'` and the `device_push_tokens.locale` CHECK is `'en'`-only (091700, undeployed); `send-notification` always writes `locale: 'en'`; web `hi.json`, locale cookie and Hindi marketing claims removed (see web `docs/MEMORY.md`).

**Verify:** `node node_modules/typescript/bin/tsc --noEmit -p .` exit 0; `node scripts/check-theme-tokens.mjs` in sync; `node scripts/check-i18n-keys.mjs` → 5414 literal keys in 603 files resolve (and exits 1 on a probe file with a missing key); `node node_modules/expo/bin/cli export --platform android` to the OS temp dir → exported (one 14 MB hbc bundle); grep of `app/` + `src/` for `hi.json`, `'hi'`, `Hindi`, `हिन्दी|हिंदी` and U+0900–U+097F = no hits.

**Left for the owner:** `docs/DESIGN-REVIEW.md` (user-owned checklist) still has Hindi checks (lines 10, 28, 61, 70, 82, 92), now not applicable. ~~The `expo-localization` dependency is unused; remove it when bun is available.~~ Done 2026-12-08 (Phase 7 QA REL-6, `npx --yes bun@1 remove expo-localization`; `rtl-detect` left the lockfile with it). Native module set changed: the next dev client and store builds must be fresh native builds (not OTA).

### 2026-12-08 — Phase 7 — Release / navigation / security / UX QA fixes (uncommitted, branch v2)

Verified QA findings fixed after a re-check of each against the code and installed library sources.

**App links (REL-5, NAV-01, SEC-1).** `app.config.ts` no longer claims https App Links / Universal Links:
the `android.intentFilters` entry (autoVerify, `pathPrefix "/"` on hostylia.com and app.hostylia.com)
and `ios.associatedDomains` are gone. The app routes no https URL, so once the assetlinks fingerprints
were filled in, reset-password (recovery tokens lost: `detectSessionInUrl` is false), apply/signup
share links, privacy/terms/account-deletion and web hand-offs would have landed on `+not-found`.
Introspected manifest: the main activity keeps only the `hostylia` / `exp+hostylia-mobile` schemes. If
links are wanted later, claim only a dedicated prefix (e.g. `/m/*`) and add `app/+native-intent.tsx`.
**Owner action:** the hub's `public/.well-known/assetlinks.json` + route can stay (harmless without an
autoVerify filter) but must never be paired with a manifest that claims `/`; do not publish an AASA
claiming `/`. `docs/ANDROID-LAUNCH-CHECKLIST.md` (user-owned, not edited) §14 "HTTPS intent filters …
autoVerify" + SHA step, and line 92 (EAS `EXPO_PUBLIC_RAZORPAY_KEY_ID` = "test key until live cutover",
which has no effect) need updating by the owner.

**Legal links (REL-6, UX-4, UX-5).** `src/components/LegalLinks.tsx`: `openUrl(url, onFail?)` opens
http(s) with `WebBrowser.openBrowserAsync` (never resolvable into the app) and mailto with
`Linking.openURL`, no `canOpenURL` gate; new `useOpenLegalUrl()` shows `legal.openFailed` (toast) or an
Alert with `legal.emailFallback` (the address). `useAccountDeletionPrompt` and ProfileSettingsSheet use
it. The three footer links are 44pt tall (`MIN_TOUCH_TARGET`) with a 6pt horizontal slop.
`plugins/with-upi-queries.js` now also adds `<queries>` for SENDTO + VIEW `mailto` (idempotent per
action+scheme); introspect shows them.

**Native config.** SYSTEM_ALERT_WINDOW blocked (introspect: `tools:node=remove`) (REL-7).
`ios.supportsTablet: false`: iPhone-only for v2 (REL-9; V2-PLAN §7 notes it). Hindi iOS permission
prompts: `locales/hi.json` (`ios` keys only, so Android strings.xml gets nothing) + `locales` +
`expo-localization` `supportedLocales: { ios: ["en","hi"] }` → `CFBundleLocalizations [en, hi]` (REL-8;
iOS-only on purpose: the Android branch adds `resourceConfigurations` and a system locale picker not
wired to D1, and Android permission dialogs are system text). `expo-router` `sitemap: false` (plugin
prop + `extra.router`) so `/_sitemap` never ships (NAV-03). Config-load guards on the EAS worker only
(`EAS_BUILD=true`): production Android without `GOOGLE_SERVICES_JSON` fails (REL-10, PUSH-SETUP §2.1
step 6 + troubleshooting row updated); preview/production without the Supabase URL / publishable key
fails (REL-11). Sentry now starts from `src/lib/sentry-init.ts`, the first import of `app/_layout.tsx`.

**eas.json (REL-3).** The non-numeric `ascAppId` placeholder is removed (it made every iOS submit fail).
Still an external action: create the App Store Connect record, then set the numeric Apple ID.

**Razorpay key (REL-2, downgraded to docs).** Behaviour is as designed (contract §B17: key from the
server; the order is bound to it). `.env.example` explains it; unused `student.feesPayNote` removed
(en + hi). **Corrected 2026-12-08 (Phase 7 QA REL-2):** the cutover is NOT pending: production
(`umznrrdqduynifpatslb`) has used `rzp_live_` keys since 2026-09-16 (8 `payment_orders` idempotency keys
end `:live`, none `:test`), so every build pointed at it (development, preview, production) and the web
app charge real money today. V2-PLAN §7 runbook rewritten accordingly (steps 1–2 past; test smoke only
on a separate staging project, else a minimum live smoke + dashboard refund). The local `.env` still has
an `EXPO_PUBLIC_RAZORPAY_KEY_ID` line; it is inert.

**Navigation guards (NAV-04, NAV-05, UX-2, UX-3).**
- `+not-found`: both buttons go through the index gate (`router.replace("/")`,
  `goBackOrReplace("/")`) instead of guessing from a possibly unresolved workspace.
- `access-pending`: signed out → login; a resolved workspace → its home; idle/resolving → ShellLoading;
  error → ShellError (not while the user's own Refresh runs). Refresh relies on the store-driven
  redirect; "still pending" only for a still-unlinked account.
- `web-handoff`: only SUPER_ADMIN sees it; others redirect to their home / access-pending / login.
- `ShellError` (RoleShellGate) is now a danger `EmptyState` (CloudOff icon, new
  `auth.workspace.loadFailedTitle`) + Retry + Sign out; the index gate reuses `ShellError`/`ShellLoading`.
- access-pending, web-handoff, index and not-found use `@/design` Button (48pt min, growing labels,
  `isLoading`); the access-pending help link is 44pt with a `.catch` → `auth.accessPending.mailFailed`.

**Security (SEC-2, SEC-3).**
- `useStudentDetail` requires a UUID and pins `.eq("property_id", propertyId)`; StudentDetailScreen gates
  every sub-query on the detail row having loaded (`scopedId`), StudentEditScreen gates guardians the
  same way. Sub-queries were NOT also filtered by property_id: a student's history (allocations,
  invoices) can legitimately predate a transfer; the pinned detail row is the gate.
- `src/lib/uuid.ts` is the shared `isUuid`; fees/model and staff/complaints/model re-export it.
- `src/features/auth/private-files.ts` `clearPrivateDeviceState()` (complaint share copies, KYC view
  copy, CSV exports, payment intents) runs on explicit logout, SessionGuard SIGNED_OUT and every
  workspace switch. Cash-payment intents moved to `src/features/staff/students/payment-intents.ts`, keyed
  `userId:tenantId:studentId`.

**UX.** UX-1: reopen confirm title passes `number`. UX-6: hi.json staffGate uses Devanagari throughout
(चेक इन / चेक आउट, feed pill अंदर / बाहर; no Latin IN/OUT left in any Hindi value). UX-7: inbox
timestamps use `useFormatters()` (app language, device clock: the inbox spans roles/properties);
presenter returns `fullTime` for the detail sheet; rows older than 7 days show day-month (with the year
when not this year).

**Verification:** mobile tsc exit 0; check-theme-tokens in sync; en/hi key parity 6240/6240;
`expo config --type public/introspect` (no intent filter / associated domains, SYSTEM_ALERT_WINDOW
removed, mailto queries present, CFBundleLocalizations [en, hi], sitemap false); guards throw with
`APP_ENV=production EAS_BUILD=true EAS_BUILD_PLATFORM=android` (no google-services) and with empty
Supabase vars, and pass for a preview iOS EAS env; `expo export` android and ios succeed.

**Deferred / next:** device QA of the new Phase 7 matrix lines (V2-PLAN §7); App Store Connect record +
numeric `ascAppId`; owner updates to ANDROID-LAUNCH-CHECKLIST §14 and line 92; Razorpay: production
already live since 2026-09-16, only the minimum live smoke + dashboard refund and the simulation-off check
remain (see the Phase 7 QA entry above); a staging Supabase project for preview builds (outside v2).

### 2026-12-08 — Phase 6 — Completeness gaps: iOS aps-environment per build profile; staff role mapping confirmed (uncommitted, branch v2)

A critic compared plan Phase 6 and contract B16 to the code and found two gaps. Both were checked first.

**1. iOS `aps-environment` (real, fixed).** Before this change the expo-notifications plugin `mode` was
`production` only for `APP_ENV=production`, so the internal `development` dev client and `preview` built
with `development`. Those builds are signed with **ad hoc** profiles, which carry `production`.
expo-notifications decides which APNs gateway a token belongs to from the embedded profile at runtime
(checked in node_modules: `getExpoPushTokenAsync.shouldUseDevelopmentNotificationService` →
expo-application `getIosPushNotificationServiceEnvironmentAsync` → `EXProvisioningProfile`, which reads
embedded.mobileprovision). The plugin writes the entitlement only when it is not already set
(`withNotificationsIOS.js`).
- `app.config.ts`: `resolveApsEnvironment()`. `IOS_APS_ENVIRONMENT` (`production` | `development`) wins.
  Any other non-empty value throws, so a typo fails the config load. When it is unset the result is
  `production` for `APP_ENV=production` and `development` otherwise, which matches a local
  `expo run:ios` signed by Xcode with a development profile. `APP_ENV` had no other use. Its only reader
  was the old `isProduction`, which is now removed. Sentry and dev-otp read `EXPO_PUBLIC_APP_ENV`, which
  is unchanged.
- `eas.json`: `development`, `preview` and `production` set `IOS_APS_ENVIRONMENT=production`.
  `development-simulator` overrides it to `development` and repeats `EXPO_PUBLIC_APP_ENV`.
- `docs/PUSH-SETUP.md`: §3 item 3 and the §6 iOS troubleshooting row were rewritten to match.

**2. Admin "new pass" / "late return" (rejected, intended).** The plan line "Warden/Admin: new pass, new
complaint, late return, KYC submitted, refund pending" lists events for staff as a group. It does not say
every event goes to both roles. The plan's own B1 spec (V2-PLAN §6) sends gate OUT/IN/LATE only to
"guardians + wardens". `GATE_PASS_REQUESTED` comes from the live, web-owned
`trg_gate_passes_notify_wardens_*` triggers. Changing either would start new bell rows for every web
Hostel Admin, a web behaviour change the docs do not support. Contract §1.5 records both as web parity.
Admins hear about late students through `GATE_PASS_OVERDUE`. Admin routing still handles
`GATE_PASS_REQUESTED` (Operations › Gate › Approvals, `passId`) and `LATE_ENTRY` (Gate › Feed) if such a
row ever arrives, for example for an admin who also holds a warden assignment. The priming copy
(`value.ts` ADMIN) does not promise these events. Warden `REFUND_PENDING_VERIFICATION` still opens the
inbox sheet, because refund approval is admin-only and refunds stay on web for wardens (V13).

**Verification:** `node node_modules/expo/bin/cli config --json` gives notifications `mode` =
`development` (unset), `production` (`IOS_APS_ENVIRONMENT=production`), `development`
(`=development`), `production` (unset with `APP_ENV=production`). `=bogus` fails with "IOS_APS_ENVIRONMENT
must be …". tsc exit 0. check-theme-tokens in sync.

**Next:** on the first EAS iOS `preview` build, confirm on a device that
`Application.getIosPushNotificationServiceEnvironmentAsync()` returns `production` and that a push arrives.
The `google-services.json` EAS file env (`GOOGLE_SERVICES_JSON`) is still needed for each environment
(PUSH-SETUP §2).

### 2026-12-08 — Phase 6 — Review fixes: logout token safety, lock gate, channels, badge, property routing, honest value copy (uncommitted, branch v2 + web feat/mobile-v2-backend)

`node node_modules/typescript/bin/tsc --noEmit -p .` exits 0. `node scripts/check-theme-tokens.mjs` passes (it now also checks 3 app.config.ts colours). `node scripts/check-notification-icon.mjs` passes on the new icon and rejects the old JPEG placeholder. en.json and hi.json both parse. Live DB, read-only: `device_push_tokens`, `backend_capabilities`, `fn_register_push_token` and `fn_push_dispatch_payloads` are still absent. Live IN_APP rows for ACCOUNTANT are only NOTICE_BROADCAST, REFUND_APPROVED, REFUND_REJECTED and STAFF_INVITE. HOSTEL_ADMIN has no GATE_PASS_REQUESTED or LATE_ENTRY. Nothing was run on a device, and no JS test runner exists.

**Fixed (mobile)**
- **Logout can no longer leave a live token** (`registration.ts`):
  - `unregisterPushForLogout` calls `fn_unregister_push_token` directly. It no longer waits behind the sync queue, where a sync could hang on capabilities, exp.host or the RPC. The `getSession` fallback runs inside the 2.5 s time box.
  - A device marker (`hostylia.push.device`, user + token) is written BEFORE every register call. It is removed only when an unregister is confirmed.
  - Whenever the app is signed out (SessionGuard SIGNED_OUT via `handlePushSignedOut`, a launch or foreground while signed out) and the marker is still there, `retireSignedOutPushToken` calls `Notifications.unregisterForNotificationsAsync()`. That is FCM deleteToken on Android and APNs unregister on iOS, checked in the 57.0.26 .d.ts and PushTokenModule.kt. Expo then answers `DeviceNotRegistered` and push-dispatch prunes the row. This covers a failed or timed-out logout unregister and an expired session.
  - A register that resolves after a logout started is unregistered at once.
  - Syncs wait for a teardown in progress, so a fresh sign-in never registers a token that is about to die.
  - The foreground handler hides pushes while signed out.
- **Biometric lock:** PushBindings routes a tap only once `useAppLock() === "unlocked"`. Nothing is switched, opened or dismissed behind the lock.
- **Android channels:** lock-screen visibility is PRIVATE for gate, fees, complaints, chat and general. Notices get no override, so the user's own setting applies. PUBLIC is gone. Dev phones that already created the channels must reinstall (a channel's visibility is fixed at creation).
- **Notification icon:** `assets/notification-icon.png` is a real 96×96 RGBA PNG (a white rounded "H" on transparent; ascending bars would read as the signal icon). `app.config.ts` uses `NOTIFICATION_ICON`, and a config-load header check throws on a non-PNG, non-square or alpha-less file. Also added `scripts/check-notification-icon.mjs` (`check:notification-icon`), which checks the pixels too.
- **app.config.ts colours:** each one is commented with the token it copies. `check-theme-tokens.mjs` fails on drift.
- **Expo Go:** `addPushTokenListener` is called only when `isPushSupported()`, inside try/catch. On Android in Expo Go it throws through `warnOfExpoGoPushUsage`.
- **Android 7 settings:** `openPushSettings` uses the notification-settings intents only on API 26+. Below that it calls `Linking.openSettings()`.
- **Badge has one rule:** the icon badge is an exact `count: "exact", head: true` query (`notificationsUnreadCountQuery`, key `[tenant, "notifications", "unread-count", user]`, capped at 100) for the active tenant. It no longer uses the 50-row inbox list. push-dispatch's payload badge now counts the push's tenant only (web fix below), so the background and foreground values match.
- **Property routing:**
  - `chooseWorkspaceForPush` switches to the same-role workspace of the push's property when the active WARDEN / ACCOUNTANT / STUDENT workspace is for another property.
  - Hostel Admin: `selectAdminPropertyFor` (admin-property.tsx) sets the active property from the push (only when it is in the admin's loaded property list), then routes on the next tick. A KYC `?doc=` from property B no longer dead-ends on property A.
- **Priming hold:** every open design-system `<Sheet>` holds priming (`src/design/overlay-presence.ts`, counted in `Sheet.tsx`, read by `isPrimingHeld`). That includes Record payment (staff and finance), refund and gate decisions, and every form sheet.
- **Honest value copy** (`value.ts`, en + hi):
  - Each row has a `needs` permission. `pushValueItems(role, can)` drops what the workspace cannot receive: parent gate rows need `can_view_gate_events`, fees `can_pay_fees`, notices `can_view_notices`. Student rows need `gate_passes_view` / `finance_view` / `complaints_view` / `notices_view`. Warden rows need `gate_any` / `complaints` / `students_view`.
  - Admin: new complaints, KYC submitted, refunds to approve, overdue returns (GATE_PASS_OVERDUE). It has its own `push.priming.admin.*` headline.
  - Accountant: "Refund decisions" (for refunds they raised) and notices. `push.priming.accountant.*` was rewritten to match.
  - Warden: "Complaints assigned to you".
  - Parent late: "When your child checks back in late."
  - The priming headline is the role's own only when it promises nothing that was filtered out. Otherwise it is `push.priming.generic.*`. A parent with more than one linked child in the tenant gets `push.priming.parent.titleChildren`.
  - The settings "What you get" section uses the same filtered list.
- **Not live yet:** the Account › Notifications row and the settings hero say "Allowed on this phone · alerts are not live yet" (`push.status.notLiveDetail`) while B16 is not live (`usePushBackendLive`). The pill still shows the OS state.

**Fixed (web, additive, not deployed)**
- `20261208091700_push_notifications.sql`: `fn_push_dispatch_payloads.unread_count` adds `AND u.tenant_id = n.tenant_id`. The badge is per tenant, the same rule as the app.
- `rls_tests.sql`: 2 assertions in the B16 worker section. One is a precondition: an unread Tenant B row exists. The other checks that `unread_count` equals the Tenant A unread count (cap 100).
- `push-dispatch`: a comment on the badge rule.

**Rejected / deferred (with reasons)**
- **Hindi push text:** deferred as a known gap. push-dispatch sends the senders' English `title` / `body`. Localizing needs per-token locale in `fn_push_dispatch_payloads` and a Hindi title map, and the bodies would still be English. This is recorded in contract §1.4 and PUSH-SETUP §5. Re-registering on a language change is **kept**: it keeps the stored `locale` right for a later localized dispatcher, and language changes are rare.
- **Dropping `badge` from push-dispatch:** not needed, because both sides now use one rule (tenant-scoped, cap 100).

**Known gaps**
- On iOS a re-registered device token is often the same as before. After the teardown, the next sign-in may register the same token again. The upsert re-assigns the row to the new user, which is correct.
- Pushes that arrive while the app is not running after an expired session still show until the app next runs and retires the token.
- The icon is a generated placeholder glyph. Brand may supply a final white-on-transparent mark (same constraints; the check script enforces them).

**Next:** device QA from PUSH-SETUP §5 (new rows: offline logout, Android lock screen, status-bar icon). Then deploy B0 + B16 (+ B1 / B8) per the contract order.

### 2026-12-08 — Phase 6 — Role-mapping audit (backend + routing) and push prerequisites doc (uncommitted, branch v2 + web feat/mobile-v2-backend)

**Checks run**
- Mobile: `tsc --noEmit` exits 0, `check-theme-tokens` passes, and en and hi have the same 6231 keys.
- Web: `deno check` passes on `push-dispatch`.
- The SQL was not executed (no database available). It was checked by review against the live column
  types and function definitions. The new tests in `supabase/tests/rls_tests.sql` have not been run.
- Live DB, read-only, 2026-12-08:
  - distinct `event_type` / `channel` / `template_key` / `audience` counts and payload key sets;
  - triggers on `notifications` / `gate_events` / `messages` / `gate_passes` / `documents`;
  - cron jobs, and the live definitions of `fn_send_fee_reminders`, `fn_notify_wardens_gate_pass_request`,
    `fn_notify_refund_status_change` and `fn_scan_overdue_gate_passes`;
  - Vault secret names.
- B0, B1, B8 and B16 are not live. Vault already has `INTERNAL_FUNCTION_SECRET`.

**Audit result** (contract §1.5, full table):

- **Already correct (source, recipients, entity key and `student_id` all fine):**
  - Student: pass decision (B1.1), complaint update (`COMPLAINT_MESSAGE`, `COMPLAINT_RESOLVED_SUBMITTER`).
  - Warden: new pass (`GATE_PASS_REQUESTED`), new complaint (`COMPLAINT_ASSIGNED`; admins get
    `COMPLAINT_CREATED`), late return (B1.2 `LATE_ENTRY`), KYC submitted (B1.4).
  - Admin: refund pending (`REFUND_PENDING_APPROVAL`).
  - Parent: child out / in / late (B1.2 `GATE_EVENT`), chat (B8).
- **Fixed (additive, web branch, nothing deployed):**
  - **`FEE_REMINDER`** (student and parent fee due), in new `20261208091900_push_role_mapping_payloads.sql`.
    - It had no title, body, `audience` or `student_id`.
    - The **parent in-app row ignored the portal switches**, so a portal-disabled guardian would have been
      pushed an invoice they cannot open.
    - `fn_send_fee_reminders` is rewritten from the live definition: the payload gains those keys, and the
      parent IN_APP row needs both portal switches (EMAIL / SMS unchanged). The idempotency keys are the
      same, and each invoice runs in its own exception block.
  - **`NOTICE_BROADCAST` from the web "publish now" path** (`send-notification`, payload { title, body }
    only).
    - A new BEFORE INSERT trigger, `trg_notifications_link_notice` (same migration), reads the notice id
      from `send-notification`'s idempotency key and checks it is the same tenant and property.
    - It adds `notice_id` / `priority` / `category` / `audience_type`, plus `audience` + `student_id` for a
      resident student or a portal-enabled guardian. Any error leaves the row unchanged.
  - **B7 `fn_fanout_notice`** (`091000`, amended): STUDENT / PARENT rows carry `student_id`, and a parent's
    IN_APP row also needs `guardians.portal_access_enabled`.
  - **B8 `fn_notify_chat_message`** (`091100`, amended): stale participants get no row (unlinked or
    portal-disabled parent, revoked warden / admin).
  - **`push-dispatch`**:
    - `audience` fallback for legacy rows (`REFUND_PENDING_APPROVAL` → ADMIN,
      `REFUND_PENDING_VERIFICATION` → WARDEN, `SUPPORT_TICKET_RESOLVED` → ADMIN, then the template-key
      suffix `_student` / `_parent` / `_warden` / `_admin`);
    - fixed title and body for legacy `FEE_REMINDER` / `PAYMENT_RECEIPT` / `COMPLAINT_SLA_BREACH` rows.
  - **Tests:** 18 assertions in `rls_tests.sql`, section "Phase 6 push role mapping":
    - fee reminder payload, link off, account off, unlinked, idempotency;
    - B7 parent `student_id` and account flag, PARENTS tells no student / warden;
    - web notice link for student / parent / staff, cross-tenant, unknown reference;
    - B8 unlinked parent, revoked warden, account-off parent.
- **Mobile:**
  - `routing.ts`: Student `VISITOR_GATE` → Home (contract §1.3; it was the detail sheet), plus a footnote
    on push coverage.
  - `data.ts`: fixed-audience fallback that mirrors `push-dispatch`.
  - `present.ts` + en / hi: labels and tones for `COMPLAINT_ASSIGNED`, `REFUND_PENDING_VERIFICATION`,
    `REFUND_COMPLETED`, `REFUND_FAILED`.
  - Channels: mobile `channelForEvent` equals `push-dispatch` `channelFor` (checked line by line).
- **Docs:**
  - New `docs/PUSH-SETUP.md`:
    - FCM: `google-services.json` via the EAS file env `GOOGLE_SERVICES_JSON`, and the v1 service account
      via `eas credentials`;
    - APNs key via EAS;
    - `EXPO_ACCESS_TOKEN` as an optional Edge Function secret;
    - deploy order, `push-dispatch` deploy, cron and Vault;
    - device verification steps with SQL;
    - troubleshooting: `DeviceNotRegistered` pruning, `InvalidCredentials`, `MismatchSenderId`, Android
      channel importance being immutable, iOS `aps-environment` by `APP_ENV`.
  - `V2-BACKEND-CONTRACT.md`: §0.1 row for `091900`, §1.2 notes, new §1.5 (the audit table), and
    amendment notes for B7, B8 and B16. Open point 10 asks the owner to confirm the portal-gate change.

**Decisions**
- Portal switches gate only the IN_APP row. Fee and notice EMAIL / SMS / WhatsApp go out as before,
  because those channels are not the portal.
- Admins are not added to `GATE_PASS_REQUESTED` or `LATE_ENTRY` (web parity). The plan's "Warden/Admin"
  heading is read as staff.
- `send-notification` and web `src` were not edited (deployed / Lovable rule). The notice link is a DB
  trigger instead.

**Known gaps**
- Web publish-now still writes an IN_APP notice row for a guardian whose **account** portal switch is off.
  It needs a web `src` edit in `notice.functions.ts`. The push then opens "not found", never other data.
- Legacy staff recipient queries check `is_active` but not `revoked_at`. Web revocation sets both. **[Done 2026-12-08, Collab / B24: every staff recipient query now checks `revoked_at` and a reachable profile; web `listPropertyWardenIds` too]**
- `google-services.json` is not in `.gitignore`. That file is user-owned and untouched; the owner should
  add it.

**Next:** the owner reviews and deploys B0 … B16 + `091900` and `push-dispatch`, then sets up FCM, APNs
and EAS per `docs/PUSH-SETUP.md`. Then: device QA (§5 checklist), regenerate `db.types.ts` and drop the
db.pending push wrappers.

### 2026-12-08 — Phase 6 — Permission priming + Notifications settings UX (uncommitted, branch v2)

`tsc --noEmit` exits 0 and `check-theme-tokens` passes. `expo export --platform android` bundles (output written to a temp folder, not the repo). Typed routes were regenerated with `@expo/router-server` `regenerateDeclarations`, adding `/notification-settings` and `/push-priming`. en and hi both have 6227 keys with no key in only one file, and all 151 literal keys used by the new files exist in both (inserted as text). A node script checked the priming policy (`shouldOfferPriming`) against 15 cases and all passed. Live DB, read-only, 2026-12-08: `device_push_tokens`, `backend_capabilities` and both push RPCs are still absent. Nothing was run on a device, and no JS test runner exists.

**Built**
- **Priming sheet** (`app/push-priming.tsx`, a full-height root form sheet from `useActionSheetOptions()` in `header.tsx`; one detent keeps the pinned footer on screen).
  - The content is a role headline, the per-role value rows (icon + title + one line) and a footer, using the `push.priming.*` and `push.value.*` keys.
  - `?trigger=gatePass|payment` swaps the headline for that moment.
  - "Turn on notifications" calls `askForPushPermission()`, which shows the OS prompt (Android 13+ runtime permission, iOS alert/badge/sound) and then registers the device.
  - When the OS will no longer prompt, the primary button is "Open settings" instead.
  - "Not now" or swiping the sheet away snoozes it. A success toast shows on grant; a neutral "turn on later" toast shows on refusal.
- **Per-role value** (`src/features/push/value.ts`):
  - Student: pass decisions, fees due, complaint updates, notices.
  - Parent: child out/in, late return, fees due, hostel chat, notices.
  - Warden: new passes, new complaints, late returns, KYC submitted, parent messages.
  - Admin: the warden list with refunds to approve in place of parent messages.
  - Accountant: refunds, payments received, overdue invoices, notices (the events `routing.ts` maps for ACCOUNTANT).
  - **Corrected by the review-fix entry above (2026-12-08):** the admin and accountant lists promised alerts those roles never get (no GATE_PASS_REQUESTED for admins; no PAYMENT_RECEIPT / FEE_OVERDUE IN_APP for accountants). See that entry for the lists as built now.
- **Policy** (`src/features/push/priming.ts`; SecureStore key `hostylia.push.prime.<userId>`):
  - After sign-in, it is offered only when the OS can still prompt.
  - After "Not now" it returns after 7 days, then after 30 days, and never again on its own after the 3rd showing.
  - Moments (`notePushPrimingMoment("gatePass" | "payment")`) are each offered at most once ever. When the OS can no longer prompt, a moment offers Open settings instead.
  - Any two offers are at least 3 days apart, and there is at most one offer per launch.
  - It is never shown when notifications are already allowed (including iOS provisional), on a simulator or Expo Go, or while B16 is unavailable per `backend_capabilities`. B0 missing counts as unavailable, so **today it never shows** and nothing is promised that the backend cannot deliver.
- **Host** (`src/features/push/PushPrimingHost.tsx`, mounted in the root layout after the Stack):
  - It presents the sheet only when the role shell for the active tenant workspace is on screen, with no sheet route on top (settings / switch-child / switch-property / emergency-contact), the app lock open and the app in the foreground.
  - It waits 1.8 s after launch and 0.9 s after a moment, re-checks everything before `router.push`, and never runs on (auth)/OTP screens.
  - `useHoldPushPriming(isActive)` blocks it during the pay flow (order → native or web checkout → webhook confirmation sheet → simulated sheet, in `usePayInvoice`), while the gate-pass request form is open, and on the student AgreementGate.
  - Where the moments come from: a gate pass request succeeding (`GatePassRequestSheet`), and a payment being confirmed by the webhook (`PaymentConfirmSheet`, offered after the sheet closes).
- **Permission store** (`src/features/push/permission.ts`):
  - `PushPermission` is one of `unsupported(reason)`, `granted`, `provisional`, `undetermined` or `denied(canAskAgain)`.
  - `usePushPermission()` refreshes on mount, on foreground and after a request.
  - `openPushSettings(channelId?)`: on Android it sends `Linking.sendIntent` `CHANNEL_NOTIFICATION_SETTINGS` (APP_PACKAGE + CHANNEL_ID) or `APP_NOTIFICATION_SETTINGS`, and falls back to `Linking.openSettings()`. On iOS it calls `openSettings()`.
  - `readChannelEnabled()` uses `getNotificationChannelAsync`; importance NONE means off.
- **Registration status** (`registration.ts`): new `pushUnsupportedReason()` (`simulator` / `expoGo` / `platform`), `readPushRegistration(userId)` (tenant + time, never the token), `pushBackendState()`, and `subscribePushRegistration` / `pushRegistrationVersion`, which fire on store/forget and on backend-state changes.
- **Profile & Settings sheet:** a new "Notifications" group for every role. It has one "Phone notifications" row whose status pill is colour + icon + word (`status.ts`): On (success, BellRing), Quiet (warning), Off (neutral, BellOff), Blocked (danger) or Not supported (neutral, Smartphone). The subtitle explains the state, e.g. "Not supported on simulator". The row opens `/notification-settings`.
- **Notifications settings** (`app/notification-settings.tsx`, root Stack, scroll-edge header):
  1. Status hero (StatusHero), with the one action that fixes the state: Turn on, Allow banners and sounds (provisional), Open settings (blocked), or phone settings (granted).
  2. What you'll get (the role value rows).
  3. Categories, the six §1.4 channels. On Android each row shows an On/Off pill and opens that channel's system page. On iOS the rows only explain the categories, plus an "Open iPhone Settings" row.
  4. Test: a **local** notification (`scheduleNotificationAsync`, `general` channel on Android, sound default, data flag `hostylia_local_test`). It needs no server and no secret, and it is labelled as checking banners and sounds only, not delivery from the hostel. `presentation.ts` gives it a banner + sound in the foreground. It has no notification id, so a tap on it routes nowhere. Android also shows a "pull down the shade" toast.
  5. This device: Status (Connected + last checked / Connecting / Not live yet when B16 is missing / Not connected / Not supported), Signed in as (role · child/property), Alerts for (the tenant the device is registered to), device model + OS, and app version. The token is never shown.
- `PushBindings` treats `notification-settings` and `push-priming` as settled root overlays: a push tap pops them before routing.

**Decisions**
- Priming is gated on B16 being in `backend_capabilities` (contract §5.2 B16: "no push"). The settings screen still lets the user grant permission, and then says alerts are "Not live yet".
- The automatic offer never sends people to Settings. Only an explicit moment, or the settings screen, offers "Open settings" for a blocked permission.
- "Send me a test" is local only. A server-side test would need `push-dispatch` (internal secret) or a new endpoint, so none was invented.
- Hindi uses "नोटिफ़िकेशन" for phone alerts, to keep them apart from "सूचनाएँ", which is the in-app inbox and Notices. The iOS Settings path keeps the OS term "सूचनाएँ".

**Known gaps / risks**
- Not verified on a device:
  - the formSheet `[1]` detent on Android and iOS 26 glass;
  - the Android channel intent on OEM skins;
  - the provisional → full prompt on iOS;
  - the AppState flip during the Android permission dialog;
  - the test notification banner/sound.
- Priming never appears until B0 + B16 are deployed. To QA the UI before that, temporarily insert `B16` into `backend_capabilities` on a branch DB. Do not do this on live.
- Web repo: no changes.

**Next:** deploy B0 + B16 (and B1 / B8 for the gate and chat triggers), then set up FCM and APNs in EAS. Device QA should cover the priming at first sign-in for each role, the moments after a gate pass / payment, the blocked → Open settings path, the channel deep links and the local test.

### 2026-12-08 — Phase 6 — Push client core: channels, token lifecycle, handlers, tap routing, badge (uncommitted, branch v2)

`tsc --noEmit` exits 0 (the new `src/features/push/*` files are in `--listFiles`). `check-theme-tokens` passes. `expo export --platform android` bundles. en and hi both gained `push.channels.*` (6 channels × name/description, real Hindi), inserted as text. Live DB (read-only, 2026-12-08): `device_push_tokens`, `backend_capabilities` and both push RPCs are absent, so on a device the client probes once per launch and then skips silently. Nothing was run on a device; no JS test runner exists.

**Built**
- **Dependency:** `expo-device` (~57.0.2, via `expo install`), for `Device.isDevice`.
- **`src/lib/db.pending.ts`:** `registerPushToken` / `unregisterPushToken` wrappers for `fn_register_push_token(p_expo_push_token, p_platform, p_device_id, p_tenant_id, p_app_version, p_locale)` / `fn_unregister_push_token`. `PGRST202` **and `42883`** → `NotDeployedError`; other errors → `PendingRpcError` (hint `PUSH_TENANT_FORBIDDEN`, …).
- **`src/features/push/channels.ts`:** the §1.4 channels `gate`, `fees`, `complaints`, `notices`, `chat`, `general` (ids fixed forever). Gate + chat use HIGH importance, the rest DEFAULT. Fees + chat are PRIVATE on the lock screen. Names and descriptions are localized and renamed on a language change. `channelForEvent` mirrors push-dispatch. They are created at startup and awaited before any token request. `app.config.ts` `expo-notifications.defaultChannel` changed from `default` to `general`.
- **`src/features/push/registration.ts`:** the token lifecycle.
  - **When it registers:** once per launch after the workspace resolves (refreshes `last_seen_at`), on a token rotation (`addPushTokenListener` → `getExpoPushTokenAsync({ projectId, devicePushToken })`, which avoids the listener loop), on foreground when the last registration is older than 12 h, on a language change, and on a workspace switch to another tenant. The upsert moves the device to the new tenant atomically, so no unregister/register gap.
  - **What it sends:** the ACTIVE tenant, the app language (`en`/`hi`), `nativeApplicationVersion`, and a random per-install id (`hostylia.push.installation` in SecureStore, not a hardware id).
  - **When it skips:** off a physical device, in Expo Go, without an EAS projectId (dev warning only), without permission (this also retires a stored token), and for a Super Admin or no-workspace user (the token is unregistered). It also skips when B0 is present without `B16`, or after a call hits PGRST202 / 42883: skipped for this launch, probed again next launch.
  - **Stored state:** the last registration per user is kept in SecureStore (`hostylia.push.reg.<userId>`: token, tenant, locale, version, time).
  - **Ordering:** calls are serialized. A generation captured at enqueue time means a sync queued before logout never registers after it.
  - **`requestPushPermission()`:** exported for the priming screen. It creates the channels, then requests alert / badge / sound, then registers. Nothing calls it yet.
- **Logout:** `sign-out.ts` `unregisterPushToken()` now calls `unregisterPushForLogout()` BEFORE the workspace clear and `auth.signOut()`. It waits for an in-flight registration, then unregisters, with ≤ 2.5 s in total. It forgets the stored record either way and sets the badge to 0. Logout is never blocked.
- **`src/features/push/presentation.ts`:** `configurePushPresentation()`, called at module load in `app/_layout.tsx`, sets a `setNotificationHandler` that shows banner + list, plays sound for gate / chat / fees / complaints, and never sets the payload badge. `useSuppressPushWhileViewing("conversation_id", id, isFocused)` hides a foreground push for the chat thread on screen. It is wired in the parent Chat tab and in the staff `ConversationScreen`.
- **`src/features/push/data.ts`:** validates the §1.4 data object (uuids, event type, audience, entity keys + legacy `pass_id`). `rowFromPushData` is a fallback inbox row. `chooseWorkspaceForPush` picks a workspace:
  - it stays when the active workspace is in the push tenant and serves the audience (a parent child switch stays with `?child=`);
  - otherwise it picks the best workspace in that tenant (role for the audience, then property, then child) and switches;
  - with no workspace in that tenant it opens the inbox.
- **`src/features/push/PushBindings.tsx`** (mounted in the root layout inside QueryClientProvider):
  - **Received:** a push received while the app is open calls `invalidateForNotificationEvent`, now shared with the realtime channel in `src/lib/notifications.ts`.
  - **Taps:** handled through `addNotificationResponseReceivedListener` and, for a cold start, `getLastNotificationResponse()`. Each tap is handled once (request-id dedupe + `clearLastNotificationResponse`).
  - **Readiness:** routing waits for workspace `ready`, `navigationRef.isReady()` and a settled path (a role shell, the inbox, change-password, access-pending or web-handoff). A pending tap is dropped on sign-out or after 5 minutes.
  - **Workspace switch:** done through the extracted `useSwitchWorkspace()` (`use-workspace.ts`; `useWorkspace().switchWorkspace` now returns `Promise<boolean>`). Routing waits for the new shell to be on screen.
  - **Routing:** reads the full row by id (`fetchNotificationById`, RLS), falling back to the push data, and goes through the existing `notificationTarget`. With a target it dismisses the row like the bell does (`dismissNotifications`) and navigates (popping the inbox / change-password overlay first). With no target it goes to `/notifications?open=<id>`; the inbox now honours `?open=` once its refetch has settled, opening the detail sheet and dismissing the row the same way as a tap.
  - **Foreground:** refreshes a stale registration and invalidates the bell.
  - **Badge:** the app icon badge is `setBadgeCountAsync(unread bell count)` for the active tenant (the same query and cache entry as the bell, `notificationsInboxQuery`), 0 when signed out or with no tenant.

**Decisions**
- A workspace switch re-registers with the new `p_tenant_id` (contract "Workspace switch: call register again") rather than unregister + register. It unregisters only when the new workspace has no tenant or registration answers `PUSH_TENANT_FORBIDDEN`.
- The push locale is the in-app language, not the device locale. The server normalizes either way.
- Foreground notices / general pushes are quiet (no sound). On Android that means the notification goes to the shade without a heads-up.

**Known gaps / risks**
- **Permission:** nothing requests notification permission yet, so iOS and Android 13+ never register until the priming screen calls `requestPushPermission()`. Android ≤ 12 is granted by default and registers.
- **Expired session:** a session that expires (SessionGuard `SIGNED_OUT`, not our logout) cannot unregister because there is no JWT. The server row stays until another account registers on the device or push-dispatch prunes the token.
- **Cross-tenant tap:** a push for a tenant the user has no workspace in opens the inbox, which is scoped to the active tenant, so the row is not listed there.
- **Not verified on a device:** cold-start tap routing, the `resetRoot` switch followed by routing, channel creation before the Android 13 prompt, the badge on Android launchers, the iOS foreground banner suppression in chat.

**Next:** the priming screen (Phase 6), wired to `requestPushPermission()`. Deploy B0 + B16 (and B1 / B8 for the gate and chat triggers), set FCM (`google-services.json`) and the APNs key in EAS, then run the device QA above.

### 2026-12-08 — Phase 5 — Completeness gaps vs web parent portal + Parent+ extras (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles (5511 modules). en and hi both have 6094 keys (no key only in one), and every literal key used by the changed files exists in both (new: `parentHome.complaints.*`, `parentAttendance.export.*`, `parentProfile.errors.photoRemoveFailed`; inserted as text, LF like the files). The register sort of the CSV was checked with a node script against the transpiled function. Nothing was run on a device; no JS test runner exists.

**Built (3 real gaps)**
- **Home complaints tile** (web ParentHomeStatTiles `ComplaintsTile`): new `ComplaintsTile` in `src/features/parent/home-cards.tsx`, mounted only with `can_view_complaints`, from the same `useMyComplaints` cache entry as the Complaints list (no extra read). Pill = open + in-progress count (warning + Clock; danger + TimerOff when one is past its target time; success + CircleCheck "None open"), caption says what that means; tap → Complaints. Home tiles are now a list (attendance, gate pass, complaints) in two-up rows; an odd last tile spans the row (web `col-span-2`) and `HomeTile` gained `isWide` (horizontal layout, its own skeleton / error) so a full-width tile never looks empty. Rows animate with `layoutTransition`; pull to refresh shows complaint refetches.
- **Attendance CSV export** (web ExportButton `DAILY_CSV`): `src/features/parent/attendance-export.ts` (`exportChildAttendanceCsv`, `sortForRegister`) on `src/lib/csv.ts` (formula guard, BOM, share sheet). Columns Date (ISO hostel day), Day, Session, Status, Notes in the app language; oldest day first, Morning → Daily → Evening. Uses the month records the screen already read for the selected child (RLS `att_parent_read`), file `attendance-<admission no>-<YYYY-MM>.csv`. UI: "Share <month> attendance" row (spreadsheet icon, count subtitle, share glyph / spinner) in a grouped card with the Leave row; disabled while loading or with no marks; synchronous double-tap lock; toast on failure / share unavailable.
- **Remove profile photo** (web use-parent-profile `removePhoto`): `useRemoveGuardianPhoto` in `src/features/parent/profile.ts` clears the caller's own `profiles.avatar_path` (`phase1_profiles_self_all`, `id = auth.uid()`; zero rows → error), never optimistic, refreshes `profile-summary`. The photo sheet shows "Remove photo" (danger) when a photo exists, behind a destructive confirm; the avatar shows busy during change or remove; picking is ignored while either runs.

**Verified and rejected: backend not deployed (live DB, read-only, 2026-12-08)**
- Push alerts for child out/in/late (Parent+ extra) are deferred to Phase 6 / B16. `device_push_tokens` is missing and there is no `push-dispatch` EF. The B1 triggers (`trg_gate_events_notify`, `trg_gate_passes_notify_decision`) are also absent. The realtime live card, the hero ring and the notification routing are already built, and `LiveStatusCard` only promises alerts when B1 reports available.
- Starting a chat from mobile is rejected. `conversations` / `conversation_participants` have no parent INSERT policy (only `*_admin_manage` + select / self-update), so a client-side create is impossible without the B8 `open-parent-chat` EF, which is not deployed. `trg_messages_notify` is also absent. The fallback (existing OPEN PARENT_WARDEN thread + office call) stays.
- Leave visibility stays hidden. `leave_requests` only has `leave_requests_student_read` / `leave_requests_staff_read`, and `backend_capabilities` is missing. The screens are done and turn on with B15 + B0.
- The on-duty warden list needs B15. `fn_parent_hostel_contacts` is absent, and parents cannot read staff data any other way (`profiles` self only, `role_assignments` own rows, no shift tables readable). 112 + office call / SMS / WhatsApp / email work today.
- First-login guardian linking needs B5. No linking RPC exists, and the `post-login-link` EF is not deployed. Linking by phone needs the service role (forbidden in the app, M7), so mobile keeps skipping it. A parent whose first sign-in is on mobile must sign in on web once (V2-PLAN #18).

**Next**: deploy B0 / B1 / B5 / B8 / B15 (web repo), then Phase 6 push (B16). Device QA: tile grid with 1 / 2 / 3 tiles at 1.3× / 2× text and Hindi, the CSV share sheet on iOS (Files / WhatsApp) and Android (Drive / Gmail) and opening it in Excel / Sheets (Hindi status labels with BOM), the remove-photo confirm in dark mode.

### 2026-12-08 — Phase 5 — Review fixes: owner links, Home hierarchy, pinned chat composer, sheets, a11y (uncommitted, branch v2)

**What changed**
- **One-shot owner links** (`src/features/parent/owner-link.ts`, new): notification rows without `student_id` (live data: all 32 parent FEE_REMINDER, 5 PAYMENT_RECEIPT, 40 NOTICE_BROADCAST rows) now route with `?owner=<notification id>`; `useSwitchToRecordOwner` (fees), `useSwitchToComplaintOwner`, `useSwitchToNoticeOwner` look up the owner and switch child ONLY while that token is unconsumed, and consume it once the screen settles. In-app pushes never switch; a detail left open in another tab's stack no longer reverts a manual child switch (it shows "not found" for the new child).
- **Owner before flag**: invoice, receipt, payments, notice detail and notices list use a plain `ParentScopeGate`; the owner switch runs first, then `can_view_finance` / `can_view_notices` is checked. Records are not read without the flag.
- **Routing** (`routing.ts`): legacy PAYMENT_RECEIPT (`payment_number` only) → Fees › Payments `?mode=receipts&paymentNumber=` (owner looked up by number under `payments_student_read`); NOTICE_BROADCAST without `notice_id` → Notices `?property=<row.property_id>` (picks the linked child at that hostel with `can_view_notices`). Complaint / notice list forwarders carry `owner` to the detail.
- **Not shared** = `ParentNotSharedScreen`: child strip with Switch + pull-to-refresh (web ParentPageFrame parity). `ParentScopeGate` takes a `skeleton` (default child strip + cards; Home its hero skeleton; Chat `ChatThreadSkeleton`).
- **Fees**: Home "Pay" passes a fresh `pay=<token>` per tap (the tab stays mounted); Pay is a full-width `lg` button in `FeesHero`'s footer gated on `viewer.canPay` (KYC), shown locked with the reason when KYC blocks it; the KYC live poll runs only with `can_pay_fees && can_view_documents` (new `parentFees.kycHiddenBody`). Home's Pay also requires verified KYC.
- **Home hierarchy**: greeting → child hero with the live state merged in (tone ring + badge on the photo, status line under the name) → alerts limited to off-screen items (chat, complaint waiting, leave), max 2 + "N more" → live card (expected back / late by, returned late, recent movements; danger-tinted when overdue; brand "Live" marker) → tiles → fees → actions → notices (with "New" from read state). Hero: Switch under the name (`ChildSwitchChip`, shared with `ChildContextBar`), stacks at fontScale ≥ 1.3, decorative wash removed.
- **Chat**: shell channel topic = sorted id set hash (realtime-js returns a leaving channel for a reused topic, which stopped live updates); composer pinned in new `ComposerBar` (glass chrome, natively measured bottom safe area, drops it while the keyboard is up); hint only on an empty thread.
- **Design primitives** (src/design): `SheetScreen` (glass-aware sheet body, `insets.bottom + 32`, title2 header + close) used by Profile & Settings, Switch child, Emergency contact; `ComposerBar` + `useKeyboardVisible`; `Eyebrow` (no uppercase/tracking in Hindi); `fadeOut`; `StatusHero` gained `isCritical` / `onPress` / `header` / `accessibilityExtra` (ParentPassHero now composes it); `ActionGrid` `isStaggered` + subtitles on square tiles; `Banner` pressable = PressableFeedback + chevron + live region + iOS announcement; `ListRow` `isSelected`.
- **A11y**: GatePassTile label includes the pill status; live card label includes "Returned late" / unknown copy; `ChildContextBar` `trailingAccessibilityLabel`; switch-child rows read name + placement + selected; attendance skeleton roles, Retry on day movements, not-shared card = EmptyState, today's scans no longer listed twice; tab roots share the default gap; profile accordion chevron animates and the panel fades out; "Child missing?" hidden with no linked child.

**Rejected / not changed**: none of the 28 findings were rejected; #3 and #24 (same "not shared has no Switch"), #13/#25 (ChildContextBar trailing), #5/#20 (owner revert) were duplicates and fixed once.

**Known issues**: repeat taps of the SAME notification reuse its token (owner switch and `?child=` both apply once per notification id per session). `ComposerBar` safe-area behaviour under NativeTabs needs device QA (iOS 26 floating tab bar, Android 3-button nav). Unused `parentHome.alerts.{overdue,late,fees,pass}*` keys remain in en/hi.

**Next step**: device QA of Home hierarchy at 1.3×/2× text and Hindi, pinned composer with keyboard on both platforms, notification deep links from live legacy rows for a two-child parent.

### 2026-12-08 — Phase 5 — Leave, Emergency contact, Notices, Parent profile, Settings, notification routing (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles (5507 modules). en and hi both gained the same keys (new namespace `parentProfile`; additions to `parentLeave`, `parentNotices`, `parentContacts`), inserted as CRLF text; every literal key in the new and changed files exists in both. The contact-link helpers (tel / SMS / WhatsApp / mailto normalisation, landline exclusion) were checked with a node script against the transpiled module. Typed routes regenerated. Nothing was run on a device; no JS test runner exists.

**Live DB (read-only) checks**
- `backend_capabilities` is still missing and `fn_parent_hostel_contacts` is not deployed, so B15 leave stays hidden (screens explain) and Emergency contact uses the §5.2 office fallback (direct `properties` read, no on-duty list).
- `leave_requests`: only `leave_requests_staff_read` and `leave_requests_student_read` exist (no parent policy until B15).
- `notices`: `notices read by linked parent` (ALL / PARENTS, `is_guardian_of_property`, `can_guardian_view_notices`) plus the tenant-wide `notices read published in tenant` (B13 not deployed). The parent feed and detail keep filtering `audience_type in (ALL, PARENTS)` and the child's property.
- `guardians`: `guardians_select_scoped` (own row via `profile_id`), `guardians_self_update` (`profile_id = auth.uid()`), and trigger `fn_guardians_guard_self_update`, which refuses a self-edit of phone / tenant / profile / portal access / status / deleted_at. So the parent self-edit (name, email, occupation, address) is safe as a direct update, as on web.
- `student_guardians_select_scoped` lets a guardian read their own link rows (relationship, primary, emergency contact).

**What changed**
- Leave (B15, read-only): `src/features/parent/leave.ts` (`useChildLeaveRequests` / `useChildLeaveRequest`, filtered by tenant AND student id, keyed `leaveKeys` so the switch clears it and LEAVE_REQUEST_* refreshes it; `parentLeaveTimeline` with third-person wording). `home/leave.tsx` rewritten: `ChildContextBar`, a `StatusHero` (on leave now / waiting for the warden / approved coming up / nothing planned, on the hostel calendar), status segments with counts, rows → new `home/leave-detail.tsx` (caption, hero, details, rejection reason, timeline, "Ask the warden"). `?id=` on the list forwards to the detail once. `LeaveUnavailable.tsx` is the shared §5.2 state. Home's leave read moved to the parent hook.
- Emergency contact: office card gets SMS / WhatsApp / Email under the large Call button (new `ContactActions` primitive); roster wardens with their own number get SMS / WhatsApp under the row; ROLE entries say "Reached through the hostel office". SMS / WhatsApp / email open with a short message naming the child. Helpers in `src/features/parent/contact-links.ts`: WhatsApp and SMS only for full mobile numbers (Indian landlines and short codes get Call only).
- Notices: list rewritten to student quality (priority segments with counts, category chips for the topics present, recency groups with pinned urgent, device-local New + Mark all read via `useParentNoticeReads`); new `home/notice-detail.tsx` (`useParentNotice`, same audience / property rules, marks read, clears the bell row). `useSwitchToNoticeOwner` switches only to a LINKED sibling whose hostel published the notice (old rows carry no `student_id`).
- Parent profile: `app/parent/profile.tsx` + `profile-edit.tsx` (outer Stack) on `src/features/parent/ParentProfileScreen.tsx` / `ParentProfileEditScreen.tsx` / `profile.ts`. Header (photo from `profiles.avatar_path`, name, Parent + status pills, Mobile · Children · Occupation strip), Contact & address (mobile locked: sign-in number, staff-only), Sign-in & account, Linked children (ONLY scope children from `fn_parent_linked_children`; link rows only add relationship / primary / emergency badges; room only with `can_view_room_allocation`; "What you can see" = the 10 web flags as Allowed / Off via new `CapabilityList`; "View {{name}}" selects that child; other-hostel children switch workspace). Edit validates with `src/schemas/guardian.ts` (web `guardianSelfEditSchema`) and updates own `guardians` row only (double-tap lock, no optimistic write).
- Profile & Settings: parent identity card (guardian name + photo) now opens My profile. Rows unchanged (child switcher, chat, complaints, payments, notices, leave [B15], emergency).
- Notification routing (PARENT): NOTICE_BROADCAST with `notice_id` → notice detail (else the list); LEAVE_REQUEST_* with `leave_request_id` → leave detail (else the list); MOVE_OUT_* → the child's Home. Everything else unchanged.
- Design: `ContactActions` and `CapabilityList` in `src/design`.
- Routes: `parentStack.profile`, `profileEdit`, `noticeDetail`, `leaveDetail`.
- Cleanup: deleted the unused legacy `src/components/illustrations/ParentIllustration.tsx` (and its export).

**Known gaps / next**
- B15 not deployed: leave screens show "not available yet" and no on-duty warden list; both switch on with no app change once B15 + B0 ship.
- A NOTICE_BROADCAST link to a sibling's notice only switches when the current child has `can_view_notices` (the screen's flag gate runs first).
- Old unused i18n keys (`parent.*`, `parentLeave.subtitle` / `days` / `emptyBody`) left in place, as in earlier steps.
- Device QA not done: ContactActions in Hindi / large text, SMS and WhatsApp hand-off on iOS and Android (no WhatsApp installed → toast), photo change, profile edit keyboard, notice / leave deep links with a child switch, dark mode, VoiceOver / TalkBack on CapabilityList.

### 2026-12-08 — Phase 5 — Parent Chat tab: chat with the hostel, unread badges, deep links (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles (5494 modules). en and hi both have 5921 keys (new namespace `parentChat`), and every literal key used by the new or changed files exists in both. The pure chat rules (run grouping, "Seen" from staff `last_read_at`, newest-mine receipt, active staff count) were checked with a node script against the transpiled module. No new route, so typed routes are unchanged. Nothing was run on a device; no JS test runner exists.

**Live DB (read-only) checks**
- `open-parent-chat` is NOT deployed (edge function list) and `backend_capabilities` is still missing, so the contract §5.2 B8 fallback is what runs live today.
- `conversations_select`, `messages_select`, `cp_select` all use `can_access_conversation`: an active participant row and, for PARENT, a live link (`unlinked_at is null`, `portal_access_enabled` on link and guardian, guardian not deleted). `messages_insert` = sender is the caller AND that check; trigger `validate_message_sender` needs an active participant. `cp_update_self` lets the parent stamp their own `last_read_at`.
- Parents can read the other participants' rows (`cp_select`), so read receipts work without a backend change.
- Realtime publication: `messages` and `conversations` yes; `conversation_participants` no (receipts poll).
- Trigger `trg_messages_notify` (B8 CHAT_MESSAGE) is not deployed: only `messages_bump_conversation` and `messages_validate_sender` exist. Live data: 1 OPEN PARENT_WARDEN conversation, TEXT messages only, roles PARENT/WARDEN.

**What changed**
- `src/lib/db.pending.ts`: `openParentChat(studentId)` → `{ conversationId, created, wardenCount }` (envelope parsed, `NotDeployedError` on the gateway 404, `EdgeFunctionError` codes CHAT_NOT_LINKED / STUDENT_NOT_FOUND / RATE_LIMITED).
- `src/features/parent/chat.ts` (new): `useParentChatOpen` (B8 on every visit like web, staleTime 60 s; not deployed → session flag + fallback read of an existing OPEN PARENT_WARDEN conversation where the caller is an active PARENT participant; none → `unavailable`; link refused → `notLinked`, which re-resolves the scope), `useParentConversationMeta` (filters id + tenant + the selected child's `student_id`; re-read every 30 s while on screen for receipts), `useParentChatMessages` (runs only after meta confirmed the child; newest 200, oldest first), `useParentChatThreadRealtime` (unique topic, removed on unmount), `useSendParentChatMessage` (schema 1–4000, synchronous double-tap lock, never optimistic), `useMarkParentChatRead` (only while the tab is focused AND the app is active, so a backgrounded tab never swallows unread), `useParentChatUnread` (per LINKED child of this tenant, web `summariseRecent` rule), `useParentChatLive` (one shell channel, `conversation_id=in.(…)`), `useSwitchToConversationOwner` (owner read under RLS, switch only to a child in the linked list), pure `toChatRows` / `staffSeenAt` / `newestMineId` / `activeStaffCount`.
- Keys (`parent/keys.ts`): `chatConversation`, `chatMeta`, `chatThread`, `chatOwner` under `[tenantId, studentId, "chat", …]`; `chatUnread` = `[tenantId, null, "chat", "unread", userId, "children:<ids>"]` (cross-child, survives a switch). `isChatLiveQueryKey` (thread / meta / unread) is what sends, realtime and CHAT_* notifications invalidate — never the B8 open (rate limited 30 / 10 min); only pull-to-refresh re-opens.
- Design (`src/design/Chat.tsx`, exported from `@/design`): `ChatBubble` (mine = solid brand, theirs = secondary surface, run grouping, tail corner on the run end, `isNew` fade-in only for messages that arrive while open), `ChatDayDivider`, `ChatReceipt` + `chatReceiptIcons` (Sent = one tick neutral, Seen = two ticks brand), `ChatComposer` (pill field growing to 5 lines, 44 pt send button, field colours from the HeroUI raw vars), `ChatSuggestion` (button chip that wraps), `ChatThreadSkeleton`.
- `app/parent/(tabs)/chat/index.tsx` rewritten on `ParentScopeGate` (no flag: web has none), keyed by child (the draft never carries to a sibling): `ChildContextBar` + "Private chat with the hostel" pill, sibling-unread banner(s) with Open (switches child), thread by property-local day (Today / Yesterday / date), author labels from participant roles (profiles are self-only), times on the hostel clock, receipt under the parent's newest message, empty state "Say hello" with three tap-to-fill suggestions, no-staff-yet banner, states for loading / first-open error / not linked / unavailable (office call) / no warden (office call) / not found / closed. One keyboard mechanism: a `KeyboardAvoidingView` offset by the inline header, composer as the last item of the scroll view (same pattern as the warden thread). Pull to refresh shows only for a pull.
- Shell: Chat tab badge (`NativeTabs.Trigger.Badge`) = unread across linked children; the tabs layout owns the live channel. Home gets a "N new messages from the hostel" alert for the selected child (→ Chat) and refreshes unread on pull. Profile & Settings gets "Chat with the hostel" with an unread pill.
- Notifications: CHAT_* invalidates the live chat keys. Routing already sent `conversationId` (+ `child`, `n`); the screen now honours it and clears the param once handled.
- Cleanup: `ParentChildContext` / `useParentChild` / `ParentChildCtx` deleted from `src/lib/parent.ts`, and `scope.tsx` no longer provides the legacy context (Chat was its last user).

**Decisions**
- Opening calls B8 on every visit (web parity), so newly assigned wardens join; the 60 s staleTime and the live-only invalidation keep it far under the rate limit.
- B8 `warden_count 0` shows web's "No warden assigned yet" state (no thread), plus an office call button. A fallback-found conversation with no active staff shows its thread with a warning banner instead.
- "Seen" counts only active staff participants (WARDEN / HOSTEL_ADMIN / SUPER_ADMIN / ACCOUNTANT); a co-guardian's read never marks a message seen. Web shows no receipts; this is a mobile extra built from data the parent may already read.
- Messages from another guardian show as "Another guardian"; from the child (STUDENT participant, not used today) as the child's first name.

**Known gaps / next**
- B8 is not deployed: today a parent without an existing conversation sees "Chat is not available yet" + the office number, and nobody gets CHAT_MESSAGE notifications (trigger not deployed). Both switch on with no app change once B8 ships.
- Attachments are shown as "Sent an attachment" (no download): web parents have no attachment UI either and `documents` parent read needs `can_view_documents`.
- Old `parent.messages.*` i18n keys are now unused (left, as in earlier steps).
- The pinned-composer alternative (composer fixed above the tab bar) was not used: without `react-native-keyboard-controller` there is no single mechanism that handles the iOS glass tab bar and Android edge-to-edge reliably; revisit after device QA.
- Device QA not done: keyboard on iOS 26 (glass tab bar, minimise on scroll) and Android edge-to-edge, realtime delivery both ways with a warden, receipts flipping to Seen within 30 s, the tab badge clearing on read, a CHAT notification switching to a sibling, Hindi + large text in bubbles and suggestions, VoiceOver/TalkBack on bubbles, dark mode.

### 2026-12-08 — Phase 5 — Parent complaints: raise, track, detail, help (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles (5492 modules). en and hi both have the same keys (new namespace `parentComplaints`), and every literal key used by the new or changed files exists in both. Typed routes were regenerated (`/parent/home/complaint-new|complaint-detail|complaint-help`). Nothing was run on a device; no JS test runner exists; ESLint is not installed in this repo.

**Live DB (read-only) checks**
- `complaints parent read` (link + `portal_access_enabled` on link and guardian + `unlinked_at is null` + guardian not deleted + `can_view_complaints`), `complaints parent insert` (`created_by = auth.uid()` + `is_guardian_of_student` + `can_guardian_create_complaints`).
- `complaint_comments` has NO parent policy (staff + student only): parents cannot read the conversation, as on web.
- `complaint_categories` "categories read tenant" covers linked guardians.
- B14 is NOT deployed: no `documents parent complaint insert/read`, no `complaint-media parent insert/read`. `backend_capabilities` is still missing, so B14 / B10 report unavailable.
- `COMPLAINT_RESOLVED_SUBMITTER` notifies the creator (a parent gets `audience: PARENT`) but carries **no `student_id`**; `COMPLAINT_MESSAGE` never goes to parents.
- `v_complaints_feed` is security_invoker, so the parent policies apply to the reused student reads.

**What changed**
- **Shared complaint modules, parameterised (no copies).**
  - `model.ts`: `ComplaintAudience` (`student` | `parent`). `complaintStatusVisual(status, audience)` picks `parentComplaints.status/hero.*` for parents ("Waiting for your child"). `complaintStatusDescription(…, wording)` and `complaintTimeline(…, wording)` take `{ audience, childName }`: only the reader-phrased steps change (waiting, reopened), and RESOLVED says the CHILD can reopen within the window.
  - `queries.ts`: `useCreateComplaint` takes `author: "guardian"` (never anonymous, no block/room/bed, web parity); new `useComplaintCreatedBy` and `useComplaintOwner` (keys `created-by` / `owner` under `[tenant, student, "complaints", …]`).
  - `components.tsx`: `ComplaintStatusPill` / `ComplaintListRow` take `audience`; `AddComplaintPhotosSheet` moved here from the student detail (the student detail now imports it).
- **Design.** New `StatusHero` (tonal hero: icon well, title, line, action row; cross-fades on state change, one a11y element). `ListRow` gained `isWrapping` (no 2-line clamp, for explanatory rows and Hindi).
- **Parent module** `src/features/parent/complaints.tsx`: `complaintsHeroState` (waiting on the child → past target → being worked on → all sorted → nothing raised), `parentComplaintPlace` (room/block only with `can_view_room_allocation`), `useSwitchToComplaintOwner` (sibling switch for links without `student_id`, linked-list only), `ParentComplaintInfoCard` (with resolution note), `ParentComplaintConversationCard` (explains parents can't read the thread; "Message the warden" → Chat tab), `ParentComplaintRatingCard` (child's rating, read-only), skeleton.
- **Screens** (Home tab Stack):
  - `home/complaints.tsx` rewritten on `ParentScopeGate`: child strip, `StatusHero` with Raise (`can_create_complaints`) + Help, view-only banner, count tiles as filters, search, segments, filter sheet, rows → detail, realtime (`complaints`, this child), pull to refresh. `?complaintId=` is forwarded to the detail BEFORE the flag check (sibling complaints); `?new=1[&category=]` opens the form once when allowed.
  - `home/complaint-new.tsx`: category picker, title, description, priority, photos only when B14 is available, "never anonymous" note, one submit at a time; replaces itself with the detail.
  - `home/complaint-detail.tsx`: summary (parent wording, copy number, "Raised by you"), waiting / overdue banners, info + resolution, timeline, photos + viewer (B14 only), add photos (own active complaint, B14 on, B10 off), conversation card, rating. Reads filter by id AND the child's `student_id`.
  - `home/complaint-help.tsx`: how it works (4 steps), categories (tap → form with that category when allowed), Other hint, office call/email, Emergency contact row.
- **Routes:** `parentStack.complaintNew`, `complaintDetail`, `complaintHelp`. COMPLAINT_* parent notifications still open the list with `complaintId` (+ `child`, `n`), which pushes the detail (Back lands on the list).
- **Home:** "Raise a complaint" opens the list with `?new=1` (form on top); new alert when a complaint is WAITING_FOR_STUDENT (one → its detail, several → the list); pull to refresh includes complaints.
- **Cleanup:** removed the unused device-clock helpers `formatInr` / `fmtDateTime` / `fmtDate` from `src/lib/parent.ts`.

**Decisions**
- Module gate is `can_view_complaints` for list, form, detail and help (web `ParentPageFrame requirePermission`), even though the DB would let a raise-only parent insert.
- No reopen, rate or reply for parents (web has none; no RLS for comments; the reopen guard is student-only).
- B14 fallback (contract §5.2): photo picker and detail photos hidden while B14 is unavailable, so a parent complaint is text-only. When B14 ships, `useBackendCapability("B14")` turns both on with no code change.

**Known gaps / next**
- **Backend finding (not fixed here):** `complaints parent update own` lets a parent with `can_edit_own_complaints` UPDATE their own complaint, and `fn_complaints_guard_self_update` only restricts students (`fn_is_acting_as_student_only`), so such a parent could change staff columns (status, assignee, resolution) via direct PostgREST. Mobile never sends that update. Needs a guard extension or a narrower policy in the web repo.
- COMPLAINT_RESOLVED_SUBMITTER has no `student_id` (sibling switch handles it client-side; adding it to the payload would be cleaner).
- Old `parent.complaints.*` i18n keys are now unused (left, as in earlier steps).
- Chat (`conversationId`, B8) still uses `ParentChildContext`; remove it from `scope.tsx` / `lib/parent.ts` after the Chat step.
- Device QA not done: hero/action row at large text + Hindi, the photo picker and upload as a guardian once B14 is deployed, notification → sibling complaint switch, VoiceOver on the hero and step rows, dark mode.

### 2026-12-08 — Phase 5 — Fees tab for the parent payer (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles (5487 modules). en and hi both have 5772 keys, and every literal key used by the new or changed files exists in both. Typed routes were regenerated (`/parent/fees/invoice|payments|receipt`). Nothing was run on a device, and no JS test runner exists.

**Live DB (read-only) checks**
- `invoices_parent_read`, `payments_student_read` and `porders_student_own` all go through `is_viewing_parent`: link + `portal_access_enabled` on both the link and the guardian + `unlinked_at is null` + guardian not deleted + `can_view_finance`.
- `documents parent read` needs `can_guardian_view_documents`.
- `students parent read` needs `can_view_child_profile`.
- `properties_select_parent` exists.
- `organizations` and `fee_plans` have no parent read, so parent PDFs fall back to the property name and the stored GSTIN snapshot.
- Edge Function `razorpay-create-order` (web repo working tree) already has the B17 guardian lookup: every live, portal-enabled guardian row in the invoice's tenant, plus a link with `can_pay_fees`. It KYC-gates only a student paying for themself.

**What changed**
- **Fees modules, parameterised (no copies).**
  - `src/features/fees/viewer.ts` adds the `FeesViewer` contract: payer, studentId, propertyId, canPay / isPayPending / payBlockedNote, prefill, PDF options, web fallback URL, not-found copy, and navigation callbacks.
  - `student-viewer.ts` adds `useStudentFeesViewer`.
  - New shared screens in `src/features/fees/screens/`: `InvoiceDetailView` (with `header` slot and one-shot `autoPay`), `ReceiptView`, `PaymentsView` (with `header` slot).
  - The student `invoice` / `payments` / `receipt` routes are now thin wrappers around these views. The student Fees index uses the new shared `FeesSkeleton`, `NextDueCard` and `InvoiceBrowser` (status + year filters + cards with Reanimated entering/layout). `FeeDetailSkeleton` is shared too.
- **Pay flow.**
  - `usePayInvoice(studentId, { payer, prefill, webFeesUrl, documents })` now takes the payer from the caller; it no longer reads `useStudentSelf`.
  - A guardian's 403 shows the contract §5.2 B17 copy (`parentFees.errors.forbidden`).
  - The confirmation sheet's receipt uses the viewer's PDF options.
  - Unchanged: webhook-only confirmation (`usePaymentConfirmation`), the synchronous double-tap lock, and the simulation-mode sheets.
- **PDFs.** `FeeDocumentOptions.residentName`: a parent's PDF names the linked child even when `students` is not readable because profile view is off.
- **Parent viewer** (`src/features/parent/fees.ts`).
  - `useParentFeesViewer(child)`: guardian payer.
  - Pay = `can_pay_fees` AND the child's KYC is `verified`. This matches web, which locks Pay with `useKycComplete`. `useChildKyc` gained `{ live: true }`: staleTime 0, re-read every 30 s until verified.
  - Checkout is prefilled with the PARENT's own name.
  - `useSwitchToRecordOwner`: an invoice or payment that is not the current child's has its owner read under RLS. If that owner is in the linked list, the parent scope switches to them; otherwise the screen shows "not found". This handles FEE_REMINDER, which has no `student_id`.
- **Parent Fees tab** (`app/parent/(tabs)/fees/`).
  - `index.tsx` is rewritten on `ParentScopeGate(can_view_finance)`. Sections: child strip; hero ("Aarav's fees due"); a "payments not turned on" or "Payment opens after KYC" banner; quick actions (Pay fees / Receipts / Payment history); Next due; invoices; the latest 4 payments with "See all"; the webhook note.
  - Links: `?invoiceId=` opens that invoice. `?pay=1` (Home Pay) opens the invoice to pay first with `pay=1`, and the detail then starts paying once its rules have loaded. Each link fires once.
  - New routes: `invoice.tsx` (with a `ChildContextCaption` "Invoice for …"), `payments.tsx` and `receipt.tsx`. The Stack has `unstable_settings.initialRouteName = "index"`.
  - `parentStack` gained `invoiceDetail`, `payments` and `receipt`.
- **Parent notifications.**
  - FEE_* with `invoice_id` → invoice detail.
  - PAYMENT_* with `payment_id` → receipt; else its invoice.
  - REFUND_* → Fees (parents have no refunds, as on web).
- **Profile & Settings.** New parent row "Payments & receipts", shown when `can_view_finance` is on.
- **Other.**
  - `ChildContextCaption` (lightweight, no Switch) added to `ChildContextBar.tsx`.
  - `isKycQueryKeyFor` added to `src/features/parent/keys.ts`.
  - i18n: new namespace `parentFees` (en + hi).

**Known gaps / next**
- **KYC lock and `can_view_documents`.** Web reads `documents` for the KYC lock even when `can_view_documents` is off. In that case RLS returns no rows, so Pay stays locked with the KYC banner. Mobile matches web. The fix would be a backend RPC (for example `fn_parent_child_kyc_verified`) or a web rule change.
- **Old i18n keys.** `parent.payments.*` keys are now unused (left in place).
- **Legacy context.** Chat (`conversationId`, B8) and Complaints (`complaintId`) still use `ParentChildContext`. Remove it from `scope.tsx` / `lib/parent.ts` after those steps.
- **Device QA not done.** Untested on a device:
  - native Razorpay as a guardian, in test mode and live;
  - simulation sheet in a test build;
  - the confirmation sheet against a real webhook;
  - Home Pay → auto checkout;
  - FEE notification → sibling child switch;
  - receipt PDF share;
  - Hindi / large text / dark mode.

### 2026-12-08 — Phase 5 — Attendance tab + gate activity + Gate Pass tab (uncommitted, branch v2)

`tsc --noEmit` exits 0, `check-theme-tokens` passes, `expo export --platform android` bundles, en/hi have the same 5750 keys and every literal key used by the new/changed files exists in both. Typed routes regenerated (`/parent/gate-pass/detail`). Pure rules (day grouping on the property clock, day movements, parent pass groups, month bounds, parent timeline wording + late-entry flag) checked with a node script. Nothing was run on a device; no JS test runner exists.

**Live DB (read-only) checks**
- `att_parent_read`, `ge_parent_read` (`can_view_gate_events`), `gp_parent_read` (`can_view_gate_events`): link + `portal_access_enabled` on link and guardian + `unlinked_at is null`. Parents have NO update policy on `gate_passes`.
- `gate_pass_approvals`: `gpa_read_scoped` is staff + the student only, so parents never read it (a rejection shows its last-updated time).
- `fn_gate_passes_no_parent_approval` rewrites PENDING_PARENT → PENDING_WARDEN and forces `requires_parent_approval = false` on insert; live statuses are EXPIRED / PENDING_WARDEN / ACTIVE / REJECTED (no PENDING_PARENT). Parent approval is dead: nothing to build.
- Realtime publication: `attendance`, `gate_passes`, `gate_events` yes; `leave_requests` no. `backend_capabilities` still missing (B15 leave link stays hidden).

**What changed**
- New design primitive `ActivityTimeline` (`src/design`): day-grouped event feed (tone node + icon, rail, time, trailing pill, optional press → chevron), Reanimated fade/layout, one a11y element per event.
- `src/features/parent/`: `gate-activity.ts` (group scans by PROPERTY day with today/yesterday, day movements oldest-first, late count), `gate-pass.ts` (parent groups active/pending/history, third-person titles + descriptions), `GateActivitySection.tsx` (latest 30 scans; collapsed 5 on Attendance / 8 on Gate Pass like web; pass number + tap → pass detail; skeleton / error / empty), `gate-pass-cards.tsx` (`ParentPassHero`, `ParentPassRow`, `ParentPassStatusCard`, `ParentPassAlerts`, `ParentPassFactsCard`, `overdueLabel`), `ChildContextBar.tsx` (whose data this is + Switch). `queries.ts`: `useChildGateActivity`, `useChildGateEventsInMonth` (property-local month bounds via `propertyDayStartIso`), `useChildPassEvents`; `keys.ts`: `gateActivity`, `gateEventsMonth`, `gateEventsForPass` (all domain "gate-events", so realtime / GATE_* invalidation and child-switch removal cover them).
- `passTimeline` gained an options arg `{ audience: "parent", isLateEntry }` (parent wording for the "scan at gate" step; the gate's `is_late` on the pass's IN scan marks the return late). Student calls are unchanged.
- **Attendance tab** rewritten on `ParentScopeGate` (no `ParentChildContext`): child strip, month switcher (hostel calendar, `?month=`), summary, calendar + legend, selected-day card + that day's gate movements, Leave requests row (B15 only), Gate activity. Sections gated independently like web (`can_view_attendance` / `can_view_gate_events`; neither → not shared; gate-only → "attendance isn't shared" card + activity).
- **Gate Pass tab** rewritten (read-only): child strip, hero (out now / overdue in danger / approved / waiting for the warden / nothing in use + warden note), groups Active, Waiting for the warden, History (5 + Show all, 20-pass note), Gate activity. New **pass detail** `app/parent/(tabs)/gate-pass/detail.tsx` (`parentStack.gatePassDetail`, `?id=`): status, alerts, full timeline, facts (copy number), footer. Reads filter by id AND the selected child's `student_id`.
- Notifications: parent GATE_PASS_* now open the pass detail (`id` + `child` + `n`); the tab still honours a legacy `?passId=`. Home's pass tile and "awaiting warden" alert open the detail.
- `ParentScope.isApplyingLink`: while a notification link is switching to another LINKED child, `ParentScopeGate` shows the skeleton (no flash of the previous child's data). The link token is now state, applied once the list data exists (a failed background refetch no longer blocks it).
- i18n: new namespaces `parentGatePass`, `parentAttendance` (en + hi).

**Known gaps / next**
- Fees (`?pay=1`, `invoiceId`), Chat (`conversationId`) and Complaints (`complaintId`) parent tabs still use the legacy `ParentChildContext` and older styling.
- Old `parent.attendance.*` / `parent.gatePass.*` i18n keys are now unused (left to avoid churn).
- No attendance CSV export (web ExportButton). Device QA: calendar + ActivityTimeline at large text, Hindi lengths in the hero, deep link → detail with the child switch, realtime refresh on a scan.

### 2026-12-08 — Phase 5 — Linked children + child switcher + Home (uncommitted, branch v2)

**What changed**
- New parent scope layer `src/features/parent/`: `scope.tsx` (`ParentScopeProvider` / `useParentScope`), `selection.ts` (SecureStore-persisted selected child per `${userId}.${workspaceKey}`), `keys.ts` (`[tenantId, studentId, domain, …]` keys + matchers), `ParentScopeGate.tsx` (loading skeleton, error, access-pending 0-children state with "Check again" and other-hostel rows, optional `requireFlag` → "not shared" state), `live-status.ts` (pure in/out/overdue derivation), `queries.ts` (child gate events + one realtime channel for `gate_events`/`gate_passes` filtered `student_id=eq.<child>`, KYC summary, parent notice feed, hostel contacts), `format.ts`, `home-cards.tsx`, `LiveStatusCard.tsx`.
- Children come only from `fn_parent_linked_children` (guardian link + `portal_access_enabled` + `unlinked_at is null`), filtered to the active workspace tenant. Selection order: stored → `workspace.studentId` → primary → first; a stored id no longer linked is cleared (unlinked child disappears on the next resolve; list refetched on foreground when >30 s old). After a switch commits, every cached query whose key contains the previous `student_id` is removed. Children at another hostel switch workspace (full cache clear). The legacy `ParentChildContext` is still provided for the not-yet-migrated parent tabs.
- Home (`app/parent/(tabs)/home/index.tsx`) rewritten: child hero (signed-URL photo, ID, hostel/room/bed only with `can_view_room_allocation`, stay + KYC pills, switch pill, metric strip), live in/out card (out since HH:MM, expected back, late-by pill with icon, last 3 movements; never claims "in" without a gate record), alerts strip (overdue return / late today, overdue fees, pass awaiting warden, on leave), tiles (attendance today, fee dues with Pay → fees tab `?pay=1`, active gate pass), quick actions (complaint, chat with warden, leave [B15], emergency contact, notices), recent notices, pull-to-refresh, skeletons, Reanimated reveals.
- New routes: `app/parent/switch-child.tsx` (formSheet, detents 0.5/1), `app/parent/emergency-contact.tsx` (112, office call/email, on-duty wardens when B15), `app/parent/(tabs)/home/notices.tsx` (`?id=` opens a notice), `app/parent/(tabs)/home/leave.tsx` (B15-gated, read-only, `?id=` opens a request). `src/lib/routes.ts` `parentStack` gained `switchChild`, `emergency`, `notices`, `leave`.
- New design primitives in `src/design`: `ActionGrid`, `LiveIndicator` (reduced-motion aware), `MetricStrip`.
- `src/lib/db.pending.ts`: `parentHostelContacts` → `fn_parent_hostel_contacts(p_student_id)` (shape from web migration `20261208091400`).
- Profile & Settings (parent): child row with Switch, Complaints, Notices, Leave (B15 + attendance flag), Emergency contact.
- Notification routing (PARENT): every route carries `?child=<student_id>&n=<notification id>`; complaint/pass/gate/chat/fee/notice/leave targets wired. Gate-activity notifications invalidate gate-events + gate-pass keys.
- i18n: new namespaces `parentScope`, `parentHome`, `parentContacts`, `parentNotices`, `parentLeave` in en + hi (5658/5658 keys).

**Live DB (read-only) checks**
- `backend_capabilities` not present yet (B0 not deployed) → all capabilities report unavailable; B1 alerts are not promised, B15 leave entry points hidden, contacts fall back to a direct `properties` office read.
- Parent policies verified: `ge_parent_read`, `gp_parent_read` (`can_view_gate_events`), `att_parent_read`, `invoices_parent_read` (`is_viewing_parent`/`can_view_finance`), documents parent read (`can_guardian_view_documents`), `properties_select_parent`. `fn_parent_hostel_contacts` not deployed.

**Known gaps / next**
- Fees tab does not yet act on `?pay=1` / `invoiceId`; gate-pass `passId`, chat `conversationId`, complaints `complaintId` params are not consumed yet.
- Attendance / gate-pass / fees / chat / complaints parent tabs still use legacy `ParentChildContext`, older keys and styling — migrate them onto `ParentScopeGate` / `useParentScope` in the next steps.
- FEE_REMINDER notifications carry no `student_id` (backend). No device run; no JS test runner.

### 2026-12-08 — Phase 4 — Completeness gaps vs web admin + accountant portals (uncommitted, branch v2)

Each critic gap was checked against the web source and the mobile code first. Live DB, read-only: `storage.objects` policies for `property-media` (read: any tenant member; insert: HOSTEL_ADMIN + `is_valid_room_media_path`; delete: HOSTEL_ADMIN) and the bucket (private, 5 MB, JPG / PNG / WebP).

**Implemented**
- **My profile for Hostel Admin and Accountant** (was missing). The staff Profile module is now role-aware (`StaffProfileScreen` / `StaffProfileEditScreen` take `role: ProfileRole`):
  - assignments are read for the caller's own role;
  - role label comes from `auth.workspace.role.*`;
  - Admin: emergency contact under Additional details, no address (web admin profile);
  - Accountant: address shown and editable.
  - New schemas `adminProfileEditSchema` / `accountantProfileEditSchema` port web: email is read-only (shown disabled with a note), phone and emergency contact are optional. `useSaveStaffProfile` takes `{ role, values }` and writes web's per-role payload.
  - Routes: `/admin/profile(-edit)`, `/accountant/profile(-edit)`, registered on the outer Stacks. The Profile & Settings identity card now opens them.
- **Admin Properties list** (`/admin/operations/properties`, `PropertiesScreen` + `properties.ts`, port of web `usePropertiesOverview`):
  - Summary tiles: properties, beds, residents, occupancy.
  - Status chips with counts (`?status=`; Suspended only when present) and web's four sorts (`?sort=`) in a sheet.
  - One card per property: status (colour + icon), Current marker, occupancy % + the bed-status bar, beds · residents · blocks, vacant.
  - A tap selects the property and opens its overview. "Add a property on web" → `/admin/properties/new` (§9 wizard).
  - Entry points: Profile & Settings row (registry key `properties`), the switcher sheet's "View all properties", and the overview quick links.
  - `PROPERTY_STATUS_VISUAL` moved to `admin/property/status.ts`.
- **Room detail** (`RoomDetailScreen` + `vacancy/room.ts`; `/admin/operations/room?id=`, `/warden/brief/room?id=`, behind the vacancy guard). A Vacancy room row now opens it (`nav.toRoomDetail`). It shows:
  - cover photo, room state, facts (type, capacity, occupied, vacant, rent / month from paise, status) and amenities;
  - photos: view full screen; the Hostel Admin adds (library / camera, prepared as JPEG by the complaint photo helpers, max 5) and removes (confirm; empty storage result = not removed, as web);
  - beds with occupant names and the bed-status sheet (`rooms_beds_edit`, never for an occupied bed);
  - recent activity (port of web `buildRoomActivity`, i18n);
  - "Manage on web" → `/admin/properties/{slug}/rooms` or `/warden/rooms-beds`.
  - Keys `staffKey(t, p, "vacancy", "room" | "room-stays" | "room-photos", id)`.
- **Attendance roster CSV** (admin only; web `canExport`): an Export button on the roster shares the rows currently shown, using web's 10 columns ("Marked at" on the property clock). `AttendancePermissions.canExport` is false for a warden (web PRD).
- **Accountant granted web modules**:
  - `finance/accountant/web-modules.ts` lists Attendance, Complaints, Gate, Notices and Mess (web MORE_NAV.ACCOUNTANT keys), gated by the exported web resolver `accountantModuleGranted(bag, key)`, not by the read-only `can()`. They show as "Continue on web" rows under "On the web" in Profile & Settings.
  - Student detail: with a student key (web `accountantCanOpenStudentProfile`), "Open full profile on web" → `/accountant/students/{id}`; otherwise the old hand-off.
- **Accountant notifications**: `notificationWebPath` (routing ²²) gives the web page for COMPLAINT_*, GATE_* / VISITOR / LATE_ENTRY and NOTICE_BROADCAST when that module is granted. The inbox detail sheet, which already shows the full title and body, adds "Open on web".
- **Staff roster**: the admin's view-only banner now has "Manage staff on web" (`/admin/properties/{slug}/staff`). The header comment now cites V3 tier C rather than §9.

**Rejected / kept on web (with reasons)**
- Staff add / edit / remove, shifts, staff attendance and staff leave: V3 gives mobile only "staff on duty" (tier B, read-only); the rest is tier C, and invites / the permission matrix are §9. The hand-off is now explicit.
- Accountant operational modules in-app (Attendance, Complaints, Gate, Notices, Mess) and granted student actions or the full student workspace: V1 makes the Accountant portal read-only finance, §4 limits it to Deposit ledger / Reports / Fee plans, and S3 forbids widening student reads. They are web hand-offs instead.
- Grid / table view toggle on Properties: a desktop layout choice. The phone uses one card list.
- STAFF_INVITE notifications: invites are activated at login (`activateMyInvites`), so the detail sheet is enough.

Verification:
- `node node_modules/typescript/bin/tsc --noEmit -p .` → exit 0; `--noUnusedLocals --noUnusedParameters` is clean on touched files.
- `node scripts/check-theme-tokens.mjs` → in sync.
- `expo export --platform android` → bundled (5456 modules, scratchpad).
- Typed routes regenerated (`regenerateDeclarations`).
- en / hi parity 5494 / 5494 keys; 627 literal keys in touched files found in both.
- No device run. No JS test runner.

Next:
- Device QA: the room photo add / remove on iOS and Android, the properties cards at large text in Hindi, and the attendance action row wrapping.
- Decide whether the Accountant should read received notices in-app; it needs a plan amendment, since V1 is finance-only.

### 2026-12-08 — Phase 4 — Review fixes: refunds deep view, S3 guardian read, partial-permission rates, list states, i18n money, badges (uncommitted, branch v2)

Each finding was checked against the code first. The two RLS/RPC claims were checked on the live DB with read-only SELECTs (`pg_policies` for `guardians`; `pg_get_functiondef(fn_collection_report)`: SECURITY INVOKER, `pay` CTE reads `payments`, `ref` CTE reads `refunds`). All 15 findings were real. Two pairs were duplicates (refunds tile ×2, guardian names ×2).

- **Refunds tile → History.** `FinanceNav.toRefunds(params?: { view?: RefundQueueView })`. The accountant provider always passes `view` (`pending` by default), because `navigate()` to a mounted tab can keep a stale param. Dashboard: "awaiting admin" opens `view=pending`; "Approved, to pay out" opens `view=history` (APPROVED lives only in History). `approvedHint` now says "Opens refund history" (en + hi). The admin provider ignores the param (Approvals → Refunds).
- **S3: guardian names.** `useRefundDetail(scope, id, self, { resolveGuardianNames })`. The flag is part of the query key, so admin and accountant never share a cache entry. `RefundDetailScreen` has a required `canSeeGuardianNames` prop: the admin route passes true; the accountant route passes `permissions.canSeeStudentContact` (false). When it is false, `resolveActors` never queries `guardians`, and a parent actor shows as the unnamed "Parent" label. The wrong comment in `accountant/students.ts` is corrected. **Follow-up for web/DB:** `guardians_select_scoped` gives ACCOUNTANT tenant-wide guardian reads; plan §1 S3 should narrow it (a secure view, or drop ACCOUNTANT from the policy).
- **Collection rate under partial permissions.** The accountant dashboard shows the rate and its bar only when invoices, payments AND refunds are all readable (`canRate`). Otherwise it shows "—" with `accountantPortal.performance.rateNeedsAccess`. `CollectionsPanel` takes a required `canSeeCollected` prop. When it is false, the received / refunded / rate tiles show "—" with `staffReports.collections.needsAccess`. Billed, pending, overdue, aging and DSO stay on invoices only. Admin passes true; the accountant passes `inv && pay && ref`.
- **Occupancy export** is split from the property-total row (`canExport`; see the Reports note above).
- **New tenant with no property.** `useAdminPropertyOptional()` (null outside the admin shell) feeds `useAdminHasNoProperties()` and `AdminFirstPropertyState` (`src/features/shell/AdminNoPropertyState.tsx`): "Add your first property" plus Continue on web → `/admin/properties`. Both `FinanceNoProperty` ("pick") and `StaffNoProperty` (admin) use it, so all five admin tabs now offer the hand-off. The "pick from the header" wording stays for the case where properties exist but none is selected.
- **Paged list states.** `PagedQuery` now carries `isPlaceholderData`, `isFetchNextPageError` and `isRefetchError`, which every `useInfiniteQuery` result has. While placeholder rows are shown (`keepPreviousData`), rows are dimmed (`opacity-50`, `accessibilityState.busy`, not pressable), the count reads "Updating the list…" and a spinner sits under the toolbar. Paging pauses. The footer shows "Couldn't load more" (Retry → `fetchNextPage`) only for a next-page error, and "Couldn't refresh" (warning, Retry → `refetch`) for a refetch error. `onEndReached` is blocked only by a next-page error.
- **Error copy.** New `src/features/finance/errors.ts`: `financeErrorKey` maps network errors → `common.offline`, 42501 / PGRST301 / permission text → `finance.noAccessError`, and anything else → `finance.loadErrorBody`. `reportFinanceError` sends the raw error to Sentry (`captureError`), except offline errors. `FinanceErrorState` and the `useFinanceExport` toast no longer render raw messages.
- **Compact INR in Hindi.** `formatInrCompact` reads its suffixes from `finance.compact.{crore,lakh,thousand}` through the i18next instance (en Cr/L/K; hi " करोड़" / " लाख" / " हज़ार"). It falls back to the English suffixes if i18n is not initialised. Chart y-axes widen their left padding for Hindi (`compactAxisPadLeft`: 60 vs 40).
- **Dues pill icons:** Owes = `CircleAlert`, Not billed = `CircleDashed`, Paid up = `CircleCheck`. The Accountant Students chip bar is now `radiogroup`.
- **Fee plans** render in a FlashList with a fixed toolbar, as `FinancePagedList` does, and per-card `Reveal` is gone. `useStaffToday` / `useFormatters` / `useFeeDates` are computed once in the parent. The **support thread** mounts only the latest 30 messages; "Show N earlier messages" adds 30 more (`support.thread.showEarlier*`, en + hi).
- **Operations tab badge:** unresolved complaints on the active property plus support tickets in WAITING_FOR_ADMIN, matching web nav-badges "complaints" + "support". It reuses the hub chip's key through the new `useOperationsComplaintCounts` (`src/features/admin/operations/counts.ts`, now also used by the hub) and the Profile row's `useSupportTicketCounts` key.

Verification: `node node_modules/typescript/bin/tsc --noEmit -p .` → 0 errors. `node scripts/check-theme-tokens.mjs` → in sync. en/hi key parity 5345/5345. No device run.

Next: device QA of the placeholder dimming, the Hindi chart axes and the Operations badge. Raise the `guardians_select_scoped` accountant scope with the web/DB owner.

### 2026-12-08 — Phase 4 — Accountant Students + extras: finance-only student list/detail, Deposit ledger, Reports, Fee plans (uncommitted, branch v2)

`tsc --noEmit` exits 0, and `--noUnusedLocals --noUnusedParameters` is clean on every touched file. `check-theme-tokens` passes. `expo export --platform android` bundles (5439 modules; output in the scratchpad). Typed routes were regenerated (`regenerateDeclarations`, 12 new `/accountant/*` routes). en and hi have the same 5332 keys, and the missing-keys script finds every literal key of the touched files in both. Node scripts (TypeScript transpile, stubbed native modules) checked `planTotal` / `activeComponents` / `filterFeePlans`, `financeStay` (bed-holding first, else newest, deleted skipped), the filter parser, and the accountant notification targets (refund number, payment number, invoice number). Nothing was run on a device. No JS test runner exists.

Live DB, checked read-only:
- `students accountant read` and `allocations accountant read` are `has_tenant_role(…, 'ACCOUNTANT')` (tenant-wide, S3). `rooms` / `beds` need `can_view_rooms_beds` → `rooms_beds_view`, which an Accountant does not have by default, so room / bed embeds come back null (web shows "—" too).
- `fee_plans` / `fee_plan_components` → `can_view_fee_plans` (finance key, default on). `deposit_ledger_entries` → `can_view_payments`.
- There is no FK `allocations.fee_plan_id → fee_plans`, so plan names are a separate `fee_plans` read by id.
- `refunds` has `uniq_refunds_property_number`. Accountants have only received REFUND_APPROVED / _REJECTED (`refund_number`), NOTICE_BROADCAST and STAFF_INVITE so far; no DB function sends payment / fee notifications to accountants.

**What changed**
- **Students tab** (`AccountantStudentsScreen`, `students.ts`):
  - The assigned property's students, name A–Z, paged in the database (range + exact count, FlashList via `FinancePagedList`).
  - Search covers name and admission number only.
  - Chips with head counts (URL `?filter=`): All, Owes dues (inner join on readable owed invoices, only with `invoices_view`), Active, On notice, Moved out.
  - Each row shows name, admission number, room / bed when readable, fee plan name, status pill and a dues pill (Owes ₹… / Paid up / Not billed; colour + icon + text).
- **Finance-only student view** (`AccountantStudentScreen`, route `student-detail?id=&name=`, registered in all five tab Stacks):
  - Identity: name, admission number, status.
  - Terms: fee plan, rent and deposit agreed (allocation snapshots), stay status and dates.
  - KPIs: outstanding, deposit held, paid this FY (1 April), paid in total; plus the not-P&L note.
  - The latest 8 invoices and payments. Each opens its read-only detail in the tab; "See all" opens the Invoices / Payments tab searched by admission number.
  - Deposit entries (reused `StudentDepositSection`) and "Open deposit ledger".
  - Read-only footnote and "Continue on web".
  - Invoices, payments and deposit reuse the staff `useStudentInvoices` / `useStudentPayments` / `useStudentDepositLedger` (same `finance` keys).
- **S3:**
  - `students` reads select only id, full_name, admission_number and status, always `.eq(property_id, <own property>)`.
  - Allocations read only finance terms.
  - No phone, email, guardians, KYC, attendance, complaints or gate data, not even through embeds.
  - Correction (2026-12-08 review fixes): live `guardians_select_scoped` grants ACCOUNTANT tenant-wide SELECT on `guardians`, so RLS does NOT hide guardian rows from an accountant. Before the fix, the shared refund detail (`resolveActors`) read guardian names for accountants too; it now skips that read unless `canSeeGuardianNames` (= `canSeeStudentContact`, admin only).
  - `accountantFinancePermissions(can, true)`, so `nav.toStudent` now opens this view from invoice, payment, refund and deposit-ledger details.
- **Profile & Settings → Finance group (accountant):**
  - Deposit ledger (`payments_view`).
  - Reports (`reports_view`, off unless granted, as web).
  - Fee plans (`fee_plans_view`).
  - Each opens in the Dashboard tab Stack (`/accountant/dashboard/{deposit-ledger,reports,fee-plans}`).
- **Reports** (`AccountantReportsScreen`, web AccountantReportsScreen):
  - Collections & aging: the staff `CollectionsPanel`, with the not-P&L banner, CSV export and aging rows that open the invoice.
  - Occupancy: `OccupancyPanel` without the property total. CSV export is ON since the 2026-12-08 review fixes (separate `canExport` prop: admin + accountant yes, warden no, as on web).
- **Fee plans** (`FeePlansScreen`, role-agnostic; `fee-plans.ts`):
  - Read-only cards: status, active components with INR amounts and total, frequency, start / end, due day, grace days.
  - Search, plus status and sort in the filter sheet.
  - One bounded read (200) per property, like web.
  - New `FinancePermissions.canViewFeePlans`: admin true, accountant `fee_plans_view`.
- **Deposit ledger:**
  - `nav.toDepositLedger` now pushes the in-app `DepositLedgerScreen` in the Students tab (from a student) or the Dashboard tab, no longer the web page.
- **Notifications (routing ²¹):**
  - REFUND_APPROVED / _REJECTED with `refund_number` → `/accountant/refunds/refund-detail?number=`, resolved by `useRefundIdByNumber` (property + number, RLS).
  - Without a number, they still open Refunds History.
  - Payment received (`payment_id` / `payment_number`) and invoice overdue (`invoice_id` / `invoice_number`) were already routed and were re-checked.
- **Routes:**
  - New `accountantStack` entries:
    - `dashboard{StudentDetail,DepositLedger,Reports,FeePlans}`;
    - `students{Student,Invoice,Payment,Refund}Detail`, `studentsDepositLedger`;
    - `{payments,invoices,refunds}StudentDetail`.
  - `AccountantFinanceTab` gained `"students"`.
  - New helpers: `accountantStudentDetailPath`, `accountantDepositLedgerPath`, `AccountantStudentDetailRoute`, `AccountantDepositLedgerRoute`.
- i18n: new `accountantStudents.*`, `accountantReports.*`, `finance.feePlans.*`, `account.sections.finance`, `account.items.{depositLedger,feePlans,readOnly,reportsAccountant}` and `account.accountantFooter` (en + hi, inserted as text).

**Decisions**
- Web shows accountants the shared student directory, and opens a profile only with a student key. Mobile instead gives every accountant a finance-only view built from data they can already read on the finance pages. It never opens the staff student profile.
- S3 is not fixed (no secure view exists). Mobile reads a strict subset of what web reads and scopes every student read to the accountant's own property.
- The late-fee setting is not shown on fee plan cards: web's card does not show it, and its PERCENTAGE unit is undefined.

**Known issues / next**
- S3 backend follow-up: a secure view, or SECURITY DEFINER RPC, that returns only the finance columns for the caller's property, plus narrowing `students accountant read`, is still needed (plan §8). Mobile would then switch `students.ts` to it.
- Room / bed are blank for accountants without `rooms_beds_view` (same as web). A finance view that exposes room / bed labels would fix both.
- No payment / fee notification is sent to accountants today. The routing is ready for when the backend adds them.
- Deposit ledger / student detail opened from the Payments, Invoices or Refunds tab: the ledger falls back to the Dashboard tab (cross-tab push).
- The old `shell.accountant.studentsSoon*` keys are unused (left in place).
- Device QA:
  - the chip bar with counts in Hindi at large text;
  - the inner-join "Owes dues" filter on real data;
  - the fee plan cards in dark mode;
  - VoiceOver / TalkBack on the student rows (status + dues);
  - the refund-number deep link.

### 2026-12-08 — Phase 4 — Accountant portal core: Dashboard, Payments, Invoices, Refunds (uncommitted, branch v2)

`tsc --noEmit` exits 0, and `--noUnusedLocals --noUnusedParameters` is clean on every touched file. `check-theme-tokens` passes. `expo export --platform android` bundles (5422 modules; output in the scratchpad). Typed routes were regenerated (10 new `/accountant/<tab>/*-detail` routes). en and hi have the same 5229 keys, and a node script checked every literal key in the touched files against en.json. A node script (TypeScript transpile, stubs for native modules) checked the new pure helpers: `collectionTotals` (property-clock days, a week that starts before the 1st), DSO, not-yet-due, share %, and `invoicePeriodRange` (year rollover). Nothing was run on a device. No JS test runner exists.

Live DB, checked read-only:
- `fn_collection_report(p_property_id, p_from date default null, p_to date default null)` and `fn_aging_buckets` are SECURITY INVOKER. `can_view_invoices` / `can_view_payments` / `can_manage_refunds` are the RLS gates.
- Notifications accountants get today: REFUND_APPROVED / REFUND_REJECTED carry `{ title, reason, refund_number }` (no `refund_id`). FEE_OVERDUE carries `invoice_number` (no id). PAYMENT_RECEIPT carries `payment_number`. REFUND_PENDING_APPROVAL (admins) carries `refund_id`.

**What changed**
- **Accountant finance wiring** (`src/features/finance/accountant/`):
  - `AccountantFinanceProvider` (per tab):
    - Scope = the workspace's tenant + assigned property. There is no switcher; a workspace switch already runs `queryClient.clear()`.
    - Permissions = `accountantFinancePermissions(can, false)` from the Phase 0 resolver: an explicit bag value wins, finance keys default to true, write keys are always false. So there is no record cash, no approve, no invoice CSV, no "manage on web" and no student links.
    - Each detail opens inside the tab it came from: `accountantInvoiceDetailPath` / `accountantPaymentDetailPath` / `accountantRefundDetailPath`.
    - Lists open in their own tab. `toDues` goes to Invoices "still owed", and `toRevenue` goes to the Dashboard.
    - `toDepositLedger` opens web `/accountant/deposit-ledger` until the ledger screen lands.
    - Web links point to `/accountant/*`.
  - `AccountantFinanceRoutes`: invoice, payment and refund detail route components, plus `AccountantNoAccess`. The refund detail is `RefundDetailScreen` with `canDecide={false}` and no student link; approved payouts go to web `/accountant/refunds`.
  - `AccountantRefundsScreen` (`?view=pending|history`) wraps `RefundQueueList` with `canDecide={false}` and adds a read-only subtitle.
  - `AccountantDashboardScreen` (web AccountantDashboardScreen at parity):
    - A greeting on the property clock.
    - KPIs from `BriefKpiGrid`:
      - Total outstanding: all-time `fn_collection_report` → Invoices OUTSTANDING.
      - Today's collection, with this month's total → Payments `?today=1`.
      - Pending payments, not yet due → Invoices ISSUED.
      - Overdue invoices → Invoices OVERDUE.
    - "Refunds to follow up": the `AttentionCard` with new title/subtitle props, showing waiting-for-admin and approved-to-pay-out counts.
    - Collection performance: DSO over the last 90 property days, and collection rate with a bar.
    - Collection overview: today, this week (Monday start) and this month, from successful non-test payments by payment date on the property calendar.
    - Dues by age: icon, label, amount and share bar.
    - Recent payments and recent invoices, 6 each.
    - "More finance tools on the web".
    - The not-P&L note.
    - When there are no invoices yet, the invoice panels are replaced by web's empty card.
  - Each section is hidden when the bag denies it. With no finance module at all, the dashboard shows a no-access state.
  - `queries.ts`:
    - `useCollectionTotals` (`readAll`, 20 000 cap);
    - `useRecentPayments` and `useRecentInvoices` (S3: name + admission number only);
    - `useApprovedRefundCount` (a head count).
  - `model.ts`: pure helpers.
- **Routes:**
  - `app/accountant/(tabs)/{dashboard,payments,invoices}/{invoice,payment,refund}-detail.tsx` and `refunds/refund-detail.tsx`. Each is a one-line wrapper and is registered in `accountantStack`.
  - Each tab `_layout` wraps its Stack in the provider. Payments and Invoices use the inline header because they have a fixed search toolbar.
  - The ComingSoon placeholders for these 4 tabs are gone; Students is still a placeholder.
  - The tabs layout wraps NativeTabs in `StaffLiveScope` for the assigned property, invoices only. `StaffLiveScope` / `useStaffChannel` take a new `tables` option.
- **Shared finance changes, which the admin gets too:**
  - Invoices: an "Issued" period filter (Any time / This month / Last month / Last 3 months / This year, on the property calendar; `InvoiceListFilters.issued`, `invoicePeriodRange`, key + `issue_date` bounds, also used by the CSV).
  - Invoices also takes `initialSearch` (`?q=`).
  - `useCollectionReport(scope, null)` runs the report over all time.
  - `FinanceContextValue.noProperty`: "pick" for the admin, "unassigned" for the accountant ("No property assigned yet", web copy).
- **S3:**
  - New `FinancePermissions.canSeeStudentContact`: true for the admin, false for the accountant.
  - `shareReceiptPdf` / `shareInvoicePdf` / `useShareFeeDocument` take `{ includeContact }`. With false, the read does not select `students.phone/email` at all, and the PDF shows name, admission number and room only.
- **Notifications (accountant, routing footnote ²¹):**
  - `refund_id` → refund detail in the Refunds tab. REFUND_APPROVED / _REJECTED → Refunds History. Other REFUND_* → Pending.
  - `payment_id` → that payment. `payment_number` → Payments searched by it.
  - `invoice_id` → that invoice. FEE_OVERDUE `invoice_number` → Invoices searched by it; with no number → Overdue.
  - All of these are gated on the tab's key.
- i18n: new `accountantPortal.*`, plus `finance.invoices.filterPeriod` / `period.*` (en + hi, inserted as text). The old `shell.accountant.{dashboard,payments,invoices,refunds}Soon*` keys are now unused (left in place).

**Decisions**
- Web accountants can record payments (`payments_create`) and raise or process refunds. Mobile V1 stays read-only (V1 / plan §9), and both stay "Continue on web".
- Details push inside the current tab, so the finance tab Stacks register the details they can reach (10 thin files) instead of putting them on the outer Stack.
- Accountant PDFs leave out contact details even though web includes them. This is the stricter S3 reading; name + admission number + room are enough for a finance document.

**Known issues / next**
- Accountant Students tab (finance-focused fields), and the Deposit ledger, Reports and Fee plans as gated Profile & Settings rows, are the next step. `DepositLedgerScreen` and `RevenueScreen` already run under `useFinance()`; mount them in the dashboard Stack and switch `toDepositLedger` to it. When a student screen exists, pass `canOpenStudents` true.
- Accountant notifications with only a refund number cannot open one refund: the refund queue has no search. A `refund_id` in REFUND_APPROVED / _REJECTED payloads would be a backend amendment.
- Device QA: the large-title FlashList on the Refunds tab, the inline-header tabs with a fixed toolbar, the KPI grid / aging bars in Hindi at large text, and the PDF share without contact details.

### 2026-12-08 — Phase 4 — Admin Reports, Property overview, Staff on duty, Support (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles (output in the scratchpad). Typed routes were regenerated (3 new `/admin/operations/*` routes). en and hi have the same keys. A node script checked every literal key used in the touched files against en.json. The dynamic keys (`support.status|priority|category|sort|kpi.*Sub|errors.*`, `propertyOverview.trend.range.*|gender.*|status.*`) were checked separately. Nothing was run on a device. No JS test runner exists.

Live DB, checked read-only:
- `backend_capabilities` is still absent, so B18 (`fn_add_support_ticket_reply` / `fn_support_ticket_thread`) counts as not deployed. Neither function exists.
- `support_tickets` / `support_ticket_messages` policies:
  - select: super admin, or HOSTEL_ADMIN of the tenant;
  - ticket insert: HOSTEL_ADMIN with `created_by = uid`;
  - message insert: `author_id = uid` and not internal for a Hostel Admin.
- `fn_close_own_support_ticket(p_ticket_id)` exists. It is SECURITY DEFINER, owner-only and RESOLVED-only, and writes an audit row.
- Bucket `support-ticket-attachments` (private, 5 MB): HOSTEL_ADMIN of the tenant in the first path folder.
- Live notifications: SUPPORT_TICKET_RESOLVED carries `{ title, body, ticket_id }`. SUPPORT_SESSION_STARTED has no mobile screen.

**What changed**
- **Support** (`src/features/admin/support/`; schema `src/schemas/support-ticket.ts` mirrors the web enums and lengths):
  - The list (`/admin/operations/support`) has:
    - 4 status KPIs (Open, In progress, Waiting for you, Resolved; a tap filters);
    - a "needs your reply" banner;
    - a New ticket sheet (direct `support_tickets` insert, as web does with the admin's JWT);
    - subject search, a filter sheet (status, priority; sort newest / oldest / updated / urgent-first via priority buckets);
    - FlashList paging with range + exact count.
  - The ticket screen (`/admin/operations/support-ticket?id=`) has:
    - header pills, description, resolution;
    - Close (only when RESOLVED) via `fn_close_own_support_ticket`;
    - the thread with "You / Another admin / Hostylia support" bubbles and signed-URL attachments;
    - a reply composer with an optional photo (path `${tenant}/${ticket}/${message}/${file}` plus a `documents` row, as web). A failed photo upload after a saved reply reports "Reply sent, but the photo didn't upload".
  - Replies go through B18 when the capability is available. Otherwise they use the contract §5.2 fallback: a direct `support_ticket_messages` insert (`author_id = uid`, `is_internal_note = false`, tenant from the ticket). The thread uses `fn_support_ticket_thread` when B18 is available; otherwise it reads directly (newest 500).
  - Opening a ticket marks its unread notifications read.
  - Wrappers are in `db.pending.ts` (`addSupportTicketReply`, `supportTicketThread`).
  - Keys: `staffKey(t, null, "support", …)` (tenant-level). Polling: thread 30 s, counts 120 s. SUPPORT_TICKET_* notifications invalidate the "support" domain.
- **Property overview** (`src/features/admin/property/`, route `/admin/operations/property`), a port of web getPropertyOverviewStats / getPropertyStudentTrend, read with the admin's RLS client:
  - Hero: name, status pill with the web labels / icons, place, blocks · beds · residents, "Manage on web" → `/admin/properties/{slug}`.
  - 6 KPIs (BriefKpiGrid): residents (net this month), allotted, vacant, new, leaving (NOTICE_GIVEN / MOVE_OUT_INSPECTION due before next month), on duty today.
  - The shared OccupancyTowerCard. This is the only brand-gradient visual; the new charts use flat primary.
  - Students-staying trend (30d / 90d daily, 12m weekly, property clock), students per block, gender split. Above 20 000 rows a card shows "Continue on web".
  - **Staff on duty today**: `StaffOnDutyCard` reuses the roster summary query (`property_staff` + today's `property_staff_attendance`, same cache key). It shows PRESENT staff with a call button, the on-leave count and a "See full roster" link.
  - Quick links: Rooms & beds (vacancy: blocks / floors / rooms / beds with status), Staff, Reports, Students, web.
- **Reports (admin)**:
  - CSV export (share sheet) for Occupancy, SLA, and every unpaid invoice (`fetchAllAgingInvoices`, 1000 per page until the total, like web exportAgingInvoices). The warden still gets only the attendance export, as on web.
  - SLA assignee names for the admin come from `useAssignableWardens` + `wardenDisplayName`.
  - The Overdue tile opens Finance → Outstanding dues; an aging row opens the invoice.
  - The collections footnote no longer says export is web-only.
- **Registry / navigator / settings**:
  - `StaffModuleId` gains `property` and `support` (admin-only rows: the Property overview row before Complaints, Support last).
  - The navigator gains `toPropertyOverview`, `toSupport(ticketId?)`, `toInvoiceDetail`, and `toFinance("dues")`. All are no-ops for a warden.
  - The Profile & Settings Support row shows the waiting-for-you count (danger pill with an hourglass icon).
  - Messages stays hidden for admins (RLS participant-only).
- **Notifications**: kind `support` (`ticket_id` / SUPPORT_TICKET_*) → admin ticket thread, or the Support list without an id. The routing doc table gains footnote ²⁰.
- i18n namespaces: `support.*` and `propertyOverview.*`, plus new keys under `staff.moduleNames` / `staff.modules` and `staffReports.{exportFailed, sla.*, occupancy.*, collections.*}`, all in en + hi.

**Known issues / next**
- B18 is not deployed: replies use the direct-insert fallback. In the direct read, another admin's message is labelled "Another admin" because profiles are self-only under RLS; `fn_support_ticket_thread` would supply names. Re-check once `backend_capabilities` lists B18.
- Support tables are not in the realtime publication, so updates come from polling, focus refetch and notification invalidation.
- Structure edits (blocks / floors / rooms), staff management and staff attendance marking stay on web.
- No device QA yet. Check on a device: the KeyboardAvoidingView composer on the ticket screen (iOS / Android), the share-sheet CSVs, and the trend chart width on small phones.

### 2026-12-08 — Phase 4 — Admin Finance tab (uncommitted, branch v2)

`tsc --noEmit` exits 0 (and `--noUnusedLocals` is clean on every touched file). `check-theme-tokens` passes. `expo export --platform android` bundles (output in the scratchpad). Typed routes were regenerated (7 new `/admin/finance/*` routes). en and hi have the same 4913 keys; a node script checked 619 literal + dynamic key uses in the touched files against both. Nothing was run on a device. No JS test runner exists, so nothing here is "tested".

Live DB, checked read-only:
- `backend_capabilities` is still absent, so B12 (`record-cash-payment`) counts as not deployed: Record payment shows "Record payment on web" everywhere (contract §5.2). `fn_record_cash_payment` does not exist either.
- `fn_collection_report`, `fn_collection_series(p_property_id, p_from, p_to, p_granularity)`, `fn_aging_buckets` and `provisional_refund_paise(p_allocation_id)` are SECURITY INVOKER, so RLS applies.
- `deposit_ledger_entries`: `dep_ledger_staff_read` / `dep_ledger_student_read` / `dep_ledger_staff_insert`; columns include `allocation_id`, `direction`, `description`.

**What changed**
- **Role-agnostic finance module** (`src/features/finance/`), so the accountant portal can reuse it:
  - `access.ts`: `FinanceScope`, `FinancePermissions` (view invoices / payments / refunds, record payment, export invoices / summaries, manage on web, open students), `ADMIN_FINANCE_PERMISSIONS`, `accountantFinancePermissions(can, canOpenStudents)` (read-only: no record, no invoice CSV, no web-manage hand-offs).
  - `context.tsx`: `FinanceProvider` / `useFinance()` gives `{ scope, permissions, nav, web }`. Each portal supplies its own routes and web pages.
  - `model.ts`: pure web ports: open / payable statuses, dues summary + ageing, refunds summary, invoice filters (web order + OUTSTANDING) and sorts, payment status groups / modes / sorts, ledger running balance / summary / visuals, Revenue presets (today, Monday-start week, month, last month, year), `paiseToCsv` (exact, no floats).
  - `queries.ts`: dues summary, refunds MTD, recent transactions, dues list, invoice list (range + exact count, 20/page), invoice CSV read (`readAll`, 5000 cap), invoice / payment detail (property-scoped), payment list (incl. today's successful), `fn_collection_series`, ledger residents / one resident / ledger / provisional refund. S3: embeds only `full_name, admission_number`; name search resolves student ids only.
  - `collections.ts` (moved from the admin dashboard; the dashboard re-exports, same query keys), `export.ts` (invoice / Revenue summary / ledger CSV through `src/lib/csv.ts`).
  - Components: `FinanceBits` (rows, toolbar, filter sheet, list states, NotPnlNote), `FinancePagedList` (fixed toolbar + inset-grouped FlashList, paging, pull to refresh) + `useFinanceExport` + `useOpenFinanceWeb`, `FinanceRecordPayment` (B12 gate around the shared staff `RecordPaymentSheet`), `RevenueSeriesChart` (flat primary bars, spoken summary), `CollectionsTrendCard` (moved from the dashboard).
  - Screens: `FinanceHomeScreen`, `InvoicesScreen`, `InvoiceDetailScreen`, `PaymentsScreen`, `PaymentDetailScreen`, `DuesScreen`, `RevenueScreen`, `DepositLedgerScreen`, `FinanceNoProperty`.
- **Admin wiring:**
  - `src/features/admin/finance/AdminFinanceProvider.tsx`: admin scope / permissions / nav / web links (`/admin/finance{,/invoices,/payments,/pnl,/fee-plans}`).
  - `app/admin/(tabs)/finance/_layout.tsx` wraps the Stack in the provider. Routes: `index` (home, replaces ComingSoon), `invoices?status=`, `invoice-detail?id=`, `payments?today=1&q=`, `payment-detail?id=`, `dues?pick=1`, `revenue`, `deposit-ledger?studentId=`. They are added as `adminStack.finance*` in `src/lib/routes.ts`.
  - Refunds intents go to Approvals → Refunds / refund detail, and students to the Students Stack.
- **Finance home:** Record payment CTA (B12 → dues in pick mode; else web), KPIs (Collected MTD by payment date vs the same days last month, Billed MTD via `fn_collection_report`, Outstanding → invoices OUTSTANDING, Overdue / Due this week → dues, Refunds MTD → Approvals), collections trend, sections (Invoices, Payments, Dues, Revenue & Collections, Refunds, Deposit ledger, Fee templates on web), recent transactions, oldest dues. Cards hidden when the role can't read them (never shown as ₹0).
- **Invoices:** search (number or resident), filter sheet (status incl. "Still owed", 6 sorts), count, OUTSTANDING banner with "Show all", CSV export of every match (admin), "Issue, edit or cancel on web" banner, swipe right = Record payment on payable rows.
- **Invoice detail:** status, balance due / Not payable + void reason, Record payment (amount), resident, details, the STORED amount breakdown, payments (→ payment), notes, Share invoice PDF (rendered on the device), "cancel / adjust / reissue on web" (issued invoices are never edited).
- **Payments:** search, filters (status group, method, sort), `?today=1` (today's CAPTURED non-test payments on the property clock, status filter locked), `?q=` initial search; "recorded on the web for now" banner while B12 is not available.
- **Payment detail:** amount, status + test pill, refunded banner, details (copy number), resident, invoice (→ invoice), its refunds (→ refund), notes, Share receipt PDF for received payments only. Mobile never calls `generate-receipt` (V17 / B12).
- **Outstanding dues:** summary card (outstanding, overdue, due this week), ageing pill per row (not yet due / N days overdue: colour + icon + text), search, swipe = Record payment; `?pick=1` turns taps into "record against this invoice".
- **Revenue & Collections:** banner titled "Revenue & Collections: collections only, not P&L", presets, 7 tiles (billed, received, refunded, collected net, rate, outstanding, overdue), daily / monthly series (month for "this year"), ageing buckets, summary CSV, refund payout hand-off to web `/admin/finance/pnl`, footnote.
- **Deposit ledger:** resident picker (active residents, search, paged) → one resident: deposit held, deductions, refunded, provisional move-out refund, type chips with counts, entries with running balance and state pill, CSV.
- **Notifications (admin):** `payment_id` → payment; PAYMENT_* without one → Payments searched by `payment_number` (PAYMENT_RECEIPT payload); `invoice_id` → invoice; FEE_OVERDUE → dues; other FEE_* → invoices (routing.ts table + footnote ¹⁹).
- **Profile & Settings / Brief quick access:** admin-only "Revenue & Collections" and "Deposit ledger" rows (`STAFF_SECONDARY_MODULES` id `finance`, `roles: ["HOSTEL_ADMIN"]`; new navigator intent `toFinance`, a no-op for wardens, whose Finance stays web-only).
- **i18n:** new `finance.*` namespace and `staff.moduleNames.finance` (en + hi, inserted as text).
- Dashboard: unused imports left by the collections move were removed.

**Decisions**
- Deposit ledger is offered to the Hostel Admin too (superset role), although web only has the accountant page; its web hand-off is `/admin/finance`.
- Revenue figures are invoice-cohort (`fn_collection_report` / series), while the home "Collected" KPI and trend are cash by payment date. The labels say which, and the two definitions are never mixed in one tile.
- Record cash always starts from an invoice (dues pick list, invoice row swipe or invoice detail): B12 records against one invoice, and the sheet sends one payable invoice.
- The Dashboard collections tile still opens the Finance home.

**Known issues / next**
- B12 is not deployed, so the in-app record flow can't be exercised end to end yet. Until then every entry point is "Record payment on web".
- Receipt / invoice PDFs (`src/features/fees/documents.ts`) read the student's phone and email for the PDF header. That's fine for admins, but check S3 before the accountant portal reuses it.
- Accountant step: mount the same screens under `app/accountant/...` with a provider built from `accountantFinancePermissions(can, …)` and accountant routes (Payments / Invoices / Refunds tabs), web links `/accountant/*`, and route PAYMENT / FEE notifications to the new screens.
- Device QA: FlashList paging + swipe on invoice / dues rows, filter sheet at large text / Hindi, Revenue chart with 366 daily bars, CSV share sheet on both platforms, PDF share, pull to refresh on every list.

### 2026-12-08 — Phase 4 — Admin complaints + Operations hub polish (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles (output in the scratchpad, not the repo). Typed routes were regenerated with `EXPO_ROUTER_APP_ROOT=<repo>/app node -e "require('@expo/router-server/build/typed-routes').regenerateDeclarations('.expo/types')"`, which removed `/admin/operations/complaints`. en and hi have the same 4624 keys, and all 222 literal and dynamic keys used by the touched files exist in both. A node script (TypeScript transpiled, UI imports stubbed) checked the pure rules:
- status / triage deep links and the filter count;
- `wardensForBlock` (block scope, dedupe, the complaints permission off) and the display-name fallbacks;
- `canAssignComplaint`;
- `buildEditPatch` (trimmed text, SLA compared to the minute);
- the B22 hint and message mapping, including NotDeployedError;
- the edit schema's SLA-after-raised rule.

Nothing was run on a device.

Live DB, checked read-only:
- `backend_capabilities` is still absent, and `fn_admin_update_complaint` (B22) is NOT deployed, so Assign and Edit show the contract §5.2 fallback (one "Assign or edit on the web" button).
- Complaint notifications the DB sends: CREATED, ASSIGNED, SLA_BREACH (the escalation), MESSAGE, RESOLVED, RESOLVED_SUBMITTER, REOPEN_OVERRIDE.
- `fn_complaint_tab_counts` counts SLA breached as "open AND (sla_breached_at not null OR sla_due_at < now())". The triage "SLA overdue" view uses the same rule.
- Names: `profiles` is self-only. A Hostel Admin can read `role_assignments` ("tenant admin manage") and `property_staff` ("property_staff_admin_select"). No RPC returns staff names. Live data: 5 active warden grants and 0 linked roster rows, so on today's data every warden shows the numbered fallback.
- Admin RLS covers every Operations write:
  - `att_admin_all`, `gp_admin_all`, `vis_admin`, `mm_admin`;
  - gate_events insert through `has_operational_permission_property` (HOSTEL_ADMIN = true);
  - notices through `can_manage_notices`;
  - `gate_pass_approvals.approver_type` allows HOSTEL_ADMIN, which the direct gate decide sends for admins.

**What changed**
- **Complaints triage (admin):**
  - New `ComplaintTriageCard` under the KPI tiles, with three queues and live exact head counts (`useComplaintTriageCounts`):
    - Unassigned: open and nobody assigned.
    - SLA overdue: same rule as the KPI.
    - Urgent & high: the existing `scope: URGENT`.
  - Tapping a queue filters the list (overdue sorts by SLA due first, urgent by priority). Tapping it again clears it. A failed count shows "—" and retries on tap.
  - `ComplaintFilters.triage` (`NONE | UNASSIGNED | OVERDUE`) is also in the Filters sheet (admin only) and in `?status=UNASSIGNED|OVERDUE`. `filtersFromStatusParam` resets triage on every other link.
  - `feedQuery` now builds a single or()-tree from AND-ed groups: search, mine & unassigned, and SLA overdue (with a quoted timestamp).
  - While a triage view is on, the status chip counts come from exact head counts (`useComplaintGroupHeadCounts`), because the RPC cannot filter by assignee or overdue.
  - New permission flag `canTriage` (admin).
- **Assign (admin, B22):**
  - `useAssignableWardens` reads the active WARDEN grants on the property with their block and `permissions.complaints`. Names come from `property_staff.user_id`; a failed roster read only costs the names.
  - `wardensForBlock` repeats the B22 / web `assertWarden` rule. `wardenDisplayName` shows "You", then the roster name, then "Warden {employee_id}", then "Warden N" (earliest grant first).
  - `ComplaintAssignSheet`:
    - A radio list of wardens with scope subtitles and the current assignee marked.
    - Assigning an Open or Reopened complaint moves it to Assigned; for other open statuses only the warden changes (B22 rule).
    - Empty → "Manage staff on the web". A note explains the numbered names.
    - NotDeployedError → an inline Continue on web.
  - List rows:
    - The assignee is named in the meta line.
    - With B22 available, an unassigned open row also swipes right to Assign (next to Start working).
- **Edit (admin, B22):**
  - `ComplaintEditSheet` edits the title (3–160), description (5–4000), category (active categories of the property; the current one stays pickable even if deactivated), priority and SLA due (native DateTimeField, after the raised time).
  - It validates with the new `adminComplaintEditSchema` (src/schemas/complaint.ts) and sends only the changed keys (`buildEditPatch`). Saving with no changes closes the sheet with a "Nothing changed" toast.
  - `useAdminUpdateComplaint` calls B22 directly. There is no direct-update fallback, by contract.
- **Detail:**
  - With B22 available: Assign / Reassign warden (open complaints) and Edit details, plus "More edits on the web" for the student, room and raised time.
  - Without B22: the single "Assign or edit on the web" button, as before.
  - The assignee name comes from the warden list.
  - A RESOLVED complaint with moves left says it closes automatically after 48 h.
  - B22 hints added: ASSIGNEE_INVALID / REQUIRED, TITLE / DESCRIPTION / CATEGORY / PRIORITY / SLA_INVALID, and not deployed.
- **Operations hub** (`src/features/admin/operations/OperationsHubScreen.tsx`; the route `operations/index.tsx` is now a thin wrapper):
  - Segments, in order: Brief · Complaints · Gate · Attendance · Mess · Visitors. Complaints is new, because web gives admins a Complaints page.
  - The selector is a horizontally scrolling radio chip bar with icons, live counts (unresolved complaints, pending passes; same query keys as the modules) and a11y labels. The active chip is scrolled into view.
  - The body is keyed by property, so a property switch remounts every segment: no filters, sheets or drafts leak across properties.
  - Gate and Visitors no longer duplicate each other:
    - `GateScreen` takes a `tabs` subset; KPIs, the overdue alert and the pending / out reads follow the tabs shown.
    - The Gate segment shows Approvals · Scan · Feed; Visitors shows only the visitor log.
    - `segment=gate&tab=visitors` and `view=visitors-today` are redirected to Visitors.
  - Complaints deep links use their own params, `?complaintStatus=` and `?complaintId=`, so they never collide with Attendance's `?status=` (`ComplaintsScreen` `paramKeys`).
  - `hub.select` now merges only the keys it was given.
- **Navigation and routing:**
  - Admin `nav.toComplaints` opens the hub's Complaints segment. `ComplaintsListParams.status` also accepts `UNASSIGNED` / `OVERDUE`.
  - Admin `toGate("visitors")` opens the Visitors segment.
  - The pushed `app/admin/(tabs)/operations/complaints.tsx` route and `adminStack.complaints` were removed.
  - Admin COMPLAINT_* notifications with `complaint_id` open the complaint directly; Back lands on the hub. Without an id they open the Complaints segment.
- **Profile & Settings and Brief quick access:** new admin-only "Complaints" row (`STAFF_SECONDARY_MODULES`, `roles: ["HOSTEL_ADMIN"]`).
- **i18n:** `staffComplaints.{triage, wardens, assign, edit}`, `staffComplaints.filters.triage*`, `detail.closesAutomatically`, the new `errors.*`, `shell.ops.{complaints, withCount, a11yCount}` and `staff.modules.complaints*` (en + hi).

**Decisions**
- CLOSE and CANCEL are not admin actions. They match web exactly:
  - CLOSED is set by `fn_close_resolved_complaints` 48 h after resolution, and B22 refuses it (`COMPLAINT_CLOSE_AUTOMATIC`).
  - Only the student cancels; web has no admin cancel.
  - The admin-only transition on mobile is the existing reopen override (`fn_admin_reopen_complaint`, reason 10–1000, double confirm).
- Assign and Edit are hidden until B22 is in `backend_capabilities` (contract §5.2: no direct-update fallback, because the audit lives in the RPC). Status moves keep the existing B22-or-direct path.
- The hub uses a scrolling chip bar instead of a 6-way segmented control: six labels do not fit a phone at large text or in Hindi.

**Known issues / next**
- Warden names: with no roster rows linked, wardens show "Warden N". A real name source needs a backend amendment, for example a SECURITY DEFINER `fn_admin_property_wardens(property_id)` returning user id + full name to Hostel Admins of that property. Profiles RLS stays untouched.
- The assign, edit and triage flows can't be exercised end to end until B22 is deployed.
- Comments are still polled, not realtime.
- Switching property drops an unsaved attendance draft in the hub. This was true before, because Attendance was already keyed by property. There is no prompt.
- Device QA:
  - the chip bar scroll-into-view, Hindi at large text, the assign radio list with TalkBack / VoiceOver;
  - the DateTimeField SLA picker on both platforms;
  - two swipe actions (Assign + Start) on one row;
  - the Visitors segment's fixed mount.

### 2026-12-08 — Phase 4 — Admin Approvals hub (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles (output in a temp dir, not the repo). Typed routes were regenerated with `@expo/router-server` `regenerateDeclarations` (`expo export` alone does not regenerate them). en and hi have the same 4558 keys. All 146 literal + dynamic keys used by the new and changed files exist in both. A node script checked the pure refund rules: error mapping before and after B21, the reason check, the payment balance split, actor labels and view parsing. Nothing was run on a device.

Live DB checked read-only:
- `backend_capabilities` is still absent.
- `fn_approve_refund` is still pre-B21: the reason is optional and errors are plain `P0001` messages with no hints. Its rules: HOSTEL_ADMIN of the property, PENDING_APPROVAL / DRAFT only, row lock, and APPROVED by the initiator refused ("Self-approval blocked"). Rejecting your own request is allowed.
- `trg_refund_maker_checker` re-checks self-approval. `trg_refunds_audit` audits.
- `fn_notify_refund_status_change` sends REFUND_PENDING_APPROVAL to every active HOSTEL_ADMIN with `refund_id`, `refund_number`, `student_name` and `amount_paise`. The decision notifications go to the initiator.
- Refund RLS: `refunds_staff_read` (can_manage_refunds) and `refunds_verifier_read`. `audit_logs` SELECT is `false`, so the audit log cannot be shown in the app. `profiles` is self-only, so other people's names come from `property_staff`, `role_assignments` (admin) and `guardians`.
- Approval does not start a payout. Web's `processRefund` (`razorpay-refund` EF) and `recordManualRefundPayout` are separate later actions on Finance → P&L. They stay on web (plan §9).

**What changed**
- New `src/features/finance/refunds/` (role-agnostic, ready for the accountant Refunds tab):
  - `model.ts`: views, `canDecideRefund` (PENDING_APPROVAL only, as web), `isOwnRefund`, actor model + `actorLabel`, `RefundDecisionError` + `refundDecisionErrorCode` (B21 hints, plus the unchanged message prefixes for today), `checkRefundReason` (3–500), `paymentRefundSplit` (same live set as fn_refunds_guard_amount).
  - `queries.ts`: `useRefundQueue` (Pending · History, range + exact count, 20 per page, newest first), `useRefundPendingCount` (head count; `refetchInterval` 2 min like web nav-badges), `useRefundDetail` (refund + `students(id, full_name, admission_number, profile_id)` only, per S3; plus the payment, other refunds on the payment (balance), the student's last 5 refunds, and actors resolved fail-soft). Keys: `staffKey(t, p, "refunds", …)`, a new StaffDomain.
  - `mutations.ts`: `useDecideRefund` calls `fn_approve_refund` directly. Before sending, it checks the reason and refuses self-approval. One decision per refund at a time. Nothing optimistic: it invalidates `refunds` on success and on failure.
  - `RefundDecisionSheet` (on top of `DecisionSheet`): money is always confirmed, and swipes only preset the decision. Approve is never offered on your own request. "Not pending / not found" closes the sheet with a toast after the refetch. Other errors stay inline with the error haptic.
  - `RefundQueueList`: FlashList with a Pending / History segmented control. Swipe right = approve, left = reject (own request: reject only). Pull to refresh, skeleton / empty / error, a paging error banner, and a "payout on web" banner on History.
  - `RefundDetailScreen`: hero (amount + status), decision card, payout hand-off banner (APPROVED / PROCESSING / FAILED → web Finance P&L), request, payment + balance, timeline (`refundTimeline` from fees), "who did what", the student's other refunds, and pull to refresh.
- New `src/features/admin/approvals/ApprovalsHubScreen.tsx`: works like the Operations hub. It has a fixed segmented control (KYC · Refunds · Leave, each with its count) under an inline header. Each queue is its own FlashList, mounted on first visit and kept mounted. URL params: `?segment=`, `?doc=` (KYC document) and `?id=` (leave).
  - The route `app/admin/(tabs)/approvals/index.tsx` is now a thin wrapper.
  - New pushed route `refund-detail.tsx` (`adminStack.refundDetail`). The approvals `_layout` now uses the inline root plus pushed options.
- KYC: `useKycFocusDocument` and `KycQueueList` `focusDocumentId` / `onFocusHandled`. A pending document opens the review sheet; a decided one opens the viewer with an info toast.
- Removed `usePendingRefunds` / `useDecideRefund` (old key `["refunds", propertyId, "pending"]`) and `src/features/approvals/lists.tsx`. `useApprovalCounts` (tab badge) and the Dashboard now use `useRefundPendingCount`.
- Notifications:
  - Admin `refund_id` opens the refund detail; without an id, Approvals → Refunds.
  - KYC_* with `document_id` → Approvals → KYC `?doc=`.
  - Realtime: REFUND_* rows invalidate the staff `refunds` domain (refunds are not in the realtime publication).
- i18n: new `refundsAdmin.*`, plus `staffKyc.alreadyDecided` / `notFound` (en + hi).

**Decisions**
- Segments stay KYC · Refunds · Leave. Web's admin badges are complaints / finance-refunds / support. Complaints live in Operations, and support replies (B18) belong to the tier-B step. No admin refund-verification queue exists on web (PENDING_VERIFICATION is the warden's deposit check).
- Refund approve / reject both need a reason now (B21 parity). Approve is hidden, not just disabled, on your own request in the rows, the detail and the sheet.
- No Profile & Settings row: Approvals is a tab, and the refund detail is reached from it or from a notification.

**Known issues / next**
- Web `decideRefund` also writes a `writeFinanceAudit` row (REFUND_APPROVED / REJECTED) with the service-role key. The app cannot. `trg_refunds_audit` still records every change. A server-side audit in `fn_approve_refund` would close the gap (backend amendment).
- A refund notification for a property other than the active one shows "not found, switch hostel". Auto-switching from the payload's `property_id` is not built.
- The warden KYC deep link still opens the queue without `?doc=`.
- Device QA: swipe + confirm sheet on both platforms, the hub's fixed segment bar with three FlashLists, Hindi long labels in the segment counts, and TalkBack / VoiceOver on rows with amount + status.

### 2026-12-08 — Phase 4 — Admin Dashboard tab (uncommitted, branch v2)

`tsc --noEmit` exits 0 (also clean with `--noUnusedLocals` for every touched file). `check-theme-tokens` passes. `expo export --platform android` bundles. en and hi have the same 4472 keys; all 121 literal `t()` keys in the new module plus the dynamic sets (activity types, ranges, plan states) exist in both. Nothing was run on a device.

Live DB checked read-only: `backend_capabilities` still absent (the dashboard uses no B-function). `subscriptions_select_admin` lets a HOSTEL_ADMIN read the tenant's subscription. `role_assignments` "tenant admin manage" covers the activity feed's staff read. Realtime publication: attendance, complaints, conversations, gate_events, gate_passes, invoices, messages, notices, notifications, students (no payments / beds / documents / refunds / leave / subscriptions). `fn_aging_buckets` reads `v_invoice_aging` (current / 0-30 / 31-60 / 60+, "paid" excluded). No SUBSCRIPTION_* / PLAN_* notification is ever sent (event types checked); `fn_collection_series` exists but is invoice-cohort based, so it is NOT the web dashboard's cash-by-`paid_at` series.

**What changed**
- New `src/features/admin/dashboard/` (web admin.dashboard.tsx at parity, phone layout):
  - `model.ts`: pure ports. Plan expiry (web subscription-expiry: IST calendar days, 7-day threshold, ENDED / ENDS_TODAY / ENDING_SOON, CANCELLED never flagged, session dismiss key = subscription + end + state). Collections windows on the PROPERTY clock (this month to now vs the same elapsed span of last month; last month vs the month before), daily + running totals, delta %. Attendance rate ((present + late) / marked, pp vs yesterday). Dues from the aging buckets (overdue = every bucket but "current"). Activity item model + visuals.
  - `queries.ts`: new reads only — new residents this month, collections (CAPTURED, non-simulated, by `paid_at`, paged via `readAll`, refuses above 20k rows → web hand-off), attendance rate (4 head counts), plan expiry (latest subscription, key `[tenant, null, "subscription", …]` so a property switch keeps it), recent activity (web's 8 capped sources in one query, newest 6). Everything else reuses existing keys: occupancy (`useOccupancyReport`), aging (`useAgingBuckets`), Brief counts, KYC / refunds / leave pending, move-out count.
  - Components: `PlanExpiryBanner` (warning Clock / danger alert, Billing + Contact support hand off to web, dismiss for the session), `OccupancyTowerCard` (SVG tower filled bottom-up with the brand gradient + one column per block; legend icon + count; maintenance/blocked note; no beds → web), `CollectionsTrendCard` (This / Last month segmented control, compact INR total + delta pill, SVG area chart in a flat primary tint, best day, "Collections only, not profit and loss"), `AttentionCard` (complaints, KYC, refunds, leave, move-outs; count pill / All clear / Retry), `RecentActivityCard` (student / complaint / notice rows open their screen; simulated payments get a Test pill).
  - `AdminDashboardScreen`: plan banner → greeting on the property clock (tap = switch property when >1) → 6 KPI tiles (Occupancy, Residents + new this month, Collections MTD vs same days last month, Attendance pp vs yesterday, Overdue dues, Pending approvals) → attention → Today's operations (Brief's pending passes, out / overdue, visitors, late returns; "Open brief" → Operations hub) → occupancy tower → collections → KYC queue (3 rows) → recent activity. Body keyed by the active property. Pull to refresh refetches enabled reads; focus refetches stale enabled reads not already fetching. No property → "Add your first property" with web hand-off.
- `app/admin/(tabs)/dashboard/index.tsx` is now a thin wrapper.
- `src/features/finance/money.ts` (role-agnostic): `formatInrCompact` (web port, ₹ L / Cr / K), `signedNumber`.
- Shared staff changes: `BriefKpiGrid` takes string / null values and an optional trend. `StaffDomain` adds `dashboard` and `subscription`. The shell realtime channel adds `invoices` (domains finance + reports), so collections and dues follow a captured payment. `ReportsScreen` takes `initialView`; both reports routes read `?view=` (`parseReportView`); `nav.toReports(view?)` — the dues tile opens Reports → Collections & aging.
- Notification routing: kind `plan` (SUBSCRIPTION_* / PLAN_*) → admin Dashboard (forward-compatible; nothing sends it today). Refund pending → Approvals refunds, KYC → Approvals KYC, COMPLAINT_SLA_BREACH (`complaint_id`) → complaint, PAYMENT_* → Finance were already routed.
- i18n: new `adminDashboard.*` namespace (en + hi). Removed the old dashboard keys `shell.admin.{today, kpi*, dashboardSoon*}`.

**Decisions**
- Web parity with two deliberate differences: month windows use the property clock (plan D6) instead of the browser's, and the move-out attention count includes MOVE_OUT_INSPECTION, because it opens the Students move-out view, which lists both.
- Approvals are split into KYC / refunds / leave rows (each opens its segment); web shows only KYC.
- The collections KPI opens the Finance tab (Revenue & Collections lands there in Phase 4.5; placeholder until then). Dues open Reports → Collections & aging, the existing aging view.
- The teal brand gradient appears only in the occupancy tower / block columns; the collections chart uses a flat primary tint.

**Known issues / next**
- `usePendingRefunds` still keys `["refunds", propertyId, "pending"]` (not tenant-scoped) and loads the whole pending list for the count; the Approvals step should move it to `staffKey` with a head count.
- Beds, documents, refunds, leave and subscriptions are not in realtime: those tiles refresh on focus / pull / staleness only. The activity feed is not realtime either.
- Device QA: SVG tower + chart in both themes, the horizontal block strip, the plan banner (needs a tenant inside the 7-day window), Hindi at large text in the 2-column KPI grid.

### 2026-12-07 — Phase 3 — Completeness gaps vs web warden portal (uncommitted, branch v2)

A critic compared the web warden portal with mobile and listed 13 gaps. Each was checked against the web code and the live DB (read-only SELECTs only). Twelve are built here: gap 7 without a separate room-by-room dialog, and gap 8 without the donut. Gap 12 (OS push) is deferred. See below.

**What changed:**
- **Web-only modules** (`staff/modules.ts` `STAFF_WEB_MODULES` / `visibleWebModules`, warden only): Allocations (`allocations_create`, `/warden/allocations`) and Finance (any of `fee_plans_view` / `invoices_view` / `payments_view` / `refunds`, `/warden/finance`). They appear as "Continue on web" rows in Brief Quick access and in Profile & Settings. Admins already have the generic web row.
- **Students workspace** (`students/components/StudentsOverview.tsx`): shown only for the unfiltered directory. It has five lifecycle KPI tiles (tap to filter), a status breakdown (stacked bar plus a legend with icon, count and share), an "admission form" share card (`/apply/{slug}` via `applyUrlForProperty`, disabled unless the property status is ACTIVE), and a RecentActivityStrip (`useStudentActivityStrip`).
- **Student detail**: new Activity section (port of web buildEvents, 15 events max; date-only invoice dates sort at noon UTC) and a read-only Agreement section (latest `agreements` row; the document sheet shows the in-app agreement text). The Fees section adds the security-deposit ledger (`useStudentDepositLedger`, RLS `can_view_payments`, balance plus the latest 10 entries).
- **Attendance**: bulk tools. A Select mode adds checkbox rows (locked / leave / out-pass rows can't be selected), select all / none, bulk Present / Absent / Late (into the draft; Absent and Late ask for one shared remark), and bulk Clear (immediate, with a confirmation, `perms.canClear`). There is also a trend card (`AttendanceTrendCard`: 7 / 30 days / this month, SVG bars, pooled / best / lowest; `useAttendanceTrend` pages up to 40k rows, then shows "Continue on web").
- **CSV export** (`src/lib/csv.ts`: formula-injection guard as on web, BOM, cache dir `csv-export`, wiped on sign-out, expo-sharing). Complaints export (`complaints/export.ts`, web's 16 columns, all filtered rows up to 20k; `canExport` = admin, or a warden with `canManage`). Attendance report export (monthly per-student rows).
- **Bed status** (`vacancy/mutations.ts`, `vacancy/components/BedStatusSheet.tsx`): with `rooms_beds_edit` (admin always), a vacant bed can go to Maintenance (reason plus expected date, not in the past) or Blocked (reason), and Maintenance / Blocked can go back to vacant. This uses the RPC `fn_set_bed_status`, the same user-JWT path web uses; its 42501 / 55000 / P0002 errors are mapped. Occupied beds are read-only. The Rooms view opens a room's beds first.
- **Profile**: a "Sign-in & account" card (web WardenAccountCard). It shows the login email with Verified, the last login (`auth.getUser()`), and the account status (Unavailable when the assignments read failed with nothing to show).
- i18n (en + hi, 4344 keys each, parity checked): `staff.webModules`, `staffStudents.{overview, activity, agreement, deposit, sections.activity/agreement}`, `staffAttendance.{bulk, trend}`, `staffComplaints.export`, `staffReports.attendance.{cols, export*}`, `staffVacancy.{manageNote, bedCode, bedStatus}`, `staffProfile.account`.

**Decisions / rejected:**
- The room-by-room dialog is covered by the room filter plus select all and the bulk actions. Bulk marks go into the mobile draft (the diff-save model) rather than saving at once.
- The attendance donut is not built: web hides it on phones, and the day summary chips show the same split.
- Exports for the other report panels stay on web, because warden web hides them. Add charge, deposit edits, and the Allocations / Finance pages stay on web (V2-PLAN §9).
- OS push (gap 12) is deferred to Phase 6 (B16).

**Known issues / next:**
- The trend is computed on the device (no DB aggregates). A server RPC would remove the 40k cap.
- Device QA still to do: share sheet for CSV (iOS UTI / Android), bulk select on long rosters, bed status DateField, the admission-link share.

### 2026-12-07 — Phase 3 — Review fixes (uncommitted, branch v2)

Fifteen review findings were checked against the code, the web app and the live DB (read-only). All fifteen were real; each was fixed, one of them partly (see the roster item).

**What changed:**
- **Warden tabs** (`app/warden/(tabs)/_layout.tsx`): Attendance, Complaints and Gate are `hidden` when their module key is off (`attendance_view`, `complaints`, `gate_any`), as web dashboard-nav does for a customised permission bag. Brief and Students always show. The Brief tab badge is the unread parent-chat total.
- **Student detail** (web StudentDetailHeader parity): Record payment needs `!isArchived`. The move-out actions need a non-archived, living student (ACTIVE / NOTICE_GIVEN). Give notice needs student ACTIVE and stay ACTIVE. "Move-out on web" shows for any living student and opens the web move-out flow (`/warden/move-out/{id}`, `/admin/students/{id}/move-out`). The sheet mounts use the same guards.
- **Gate scan fallback (B3 not deployed)**: `scanDirect` checks the latest event for pass + direction. If the pass is still in its from-state and an event exists, the earlier scan was half-finished: the pass is moved (using that event's time) and no second event is inserted. If the pass already reached the target state, the intent is a retry (`isRetry` from scan-runner when it re-sends a kept intent) and the event was recorded by this user, the scan is reported as replayed instead of ALREADY_OUT / NOT_ACTIVE. The minute key (`gp:{id}:{dir}:{minute}`) is unchanged, as the contract requires.
- **Visitor check IN / OUT**: an existing event for visitor + direction while the row is still in its from-state finishes the move without a second event. The status update is guarded with `.eq('status', <read status>)`. Zero rows is fine when the row already reached the target; otherwise it fails with the already-in / not-inside error.
- **B12 record payment**: an intent with an unknown outcome (transport failure, no coded server answer) is kept per student in a module map, across sheet sessions and remounts. Reopening the sheet with the same payload reuses the key, so the server replays the first request. The intent is cleared only by a success or a coded error. A warning banner (`staffStudents.pay.unknownOutcome`) shows while one is pending.
- **Attendance reads**: new `shared/read-all.ts` pager (shared with `attendance/queries.ts`). `useAttendanceDay` (Brief KPIs, activity, Students deep link) is now paged, so a day over 1000 marks is not truncated. The roster is still filtered on the device, but it refuses above `ROSTER_DEVICE_LIMIT` = 2000 residents (`TooManyRowsError`, no retry) and shows a "Continue on web" state.
- **Realtime**: `students` (event `*`, domains students + move-out) added to the staff channel. The live publication was checked: attendance, complaints, conversations, gate_events, gate_passes, invoices, messages, notices, notifications, students.
- **Profile photo**: "Choose from library" no longer asks for media-library permission. It opens the system picker directly, because on Android 10–12 the request needs the storage permissions that app.config blocks. When camera access is blocked (`canAskAgain` false), an alert offers Open Settings.
- **Unread chats**: `useStaffUnreadChatCount` (web MessagesPanel totalUnread: newest 50 conversations, newest 300 messages, the inbox's unread rule). Shown on the Messages row in Brief Quick access and in Profile & Settings, and as the Brief tab badge. It refreshes from the messages realtime, on pull, and when a thread is marked read (that path now also invalidates `unread-total`).
- **Chat composer**: one keyboard mechanism, a `KeyboardAvoidingView` with `keyboardVerticalOffset = useHeaderHeight()` (padding on iOS, height on Android). `automaticallyAdjustKeyboardInsets` is removed. The thread auto-scrolls only on first load, or when new messages arrive while the reader is near the bottom (tracked with onScroll).
- **QR scanner**: re-reads camera permission (`getPermission`) when the app becomes active and every time the modal opens.
- **Long forms**: Notice composer and Edit student use `KeyboardAwareScroll` plus the new `KeyboardAwareTextField` (in `src/components/ui/KeyboardAwareScroll.tsx`) on both platforms.
- **Activity**: a virtualised `FlashList` of `GroupedCell` rows, with the header in ListHeaderComponent and the skeleton / error / empty states in ListEmptyComponent.
- i18n (en + hi): `staffStudents.pay.unknownOutcome`, `staffAttendance.tooLargeTitle` / `tooLargeBody`, `profile.photo.openSettings`.

**Known issues / next:**
- The roster is still built on the device, up to 2000 residents. A server-side, paged roster RPC (like web getAttendanceDayRoster) needs a backend contract amendment. **[Done 2026-12-08, Collab / B24: `fn_attendance_day_roster` exists (contract B24); the screen switch is still open, see contract §6 point 14]**
- With the fallback minute key, a lost-response retry is recognised only for the same user (`recorded_by`). Switching the fallback to `mscan:{idempotencyKey}` would need a contract amendment.
- Device QA has not been done for any of these: chat keyboard on iOS and Android (edge-to-edge), the long forms on Android, the camera Settings round trip, hidden tabs with a customised bag.

### 2026-12-07 — Phase 3 — Parent chats, Staff roster, Reports, Vacancy, Activity, Profile (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles (5334 modules). en and hi have the same 4136 keys, including the new `staffMessages.*` (45), `staffRoster.*` (82), `staffReports.*` (107), `staffVacancy.*` (44), `staffProfile.*` (18), `staff.modules.staff/vacancy/messages(+Sub)` and `staff.activity.filters/filterChip/filterLabel/emptyFiltered/showAll`. Every literal and enumerated dynamic key used by these modules exists. No lint runner is installed, so lint was not run.

Live DB checked read-only:
- `backend_capabilities` is still absent (no B-function counts as deployed).
- Realtime publication includes `messages` (has `property_id`) but not `property_staff`, `property_staff_attendance`, `rooms` or `beds`. **[Done 2026-12-08, Collab / B24: added to the publication; the staff B24 channel listens once B24 is live]**
- `messages` / `conversation_participants` RLS go through `can_access_conversation` (participant, not left). An admin is not a participant, so an admin cannot read threads. B8 `open-parent-chat` is parent-only, and web has no way for staff to start a chat. `cp_update_self` lets a participant set its own `last_read_at`.
- `property_staff` / `property_staff_attendance`: wardens can read them (`warden_can_read_property`); there are no warden write policies. `rooms` / `beds` / `floors`: warden reads go through `can_view_rooms_beds`.
- Report sources: `v_occupancy_summary`, `v_complaint_sla_summary`, `v_attendance_monthly_summary`, `fn_attendance_monthly_report`, `fn_collection_report`, `fn_aging_buckets`, `fn_aging_invoices`.

**What changed**
- Parent chats, wardens only (`src/features/staff/messages/`, `src/schemas/message.ts`):
  - Inbox (`MessagesScreen`): OPEN PARENT_WARDEN conversations this warden takes part in, newest first, paged. Student-name search runs in the DB. All / Unread chips, unread badge (shows 9+), "You: …" preview, Mark all as read.
  - Thread (`ConversationScreen`, `?id=`): bubbles grouped by property day, with role labels. Its own realtime channel (unique topic, removed on unmount). Marks the thread read on open and on each new message. Composer: 4,000 characters max, direct insert as web does, haptics. A closed or not-found thread gets its own state. There is no "start chat" (web / B8 have none for staff).
- Staff roster, read-only (`src/features/staff/roster/`): KPI tiles that also act as filters (total / active / on duty today / on leave), status and role chips with counts, and search (name / email / phone digits). Swipe a row to call. `StaffMemberSheet` shows details, call / email, a month attendance calendar (Mon-first, capped at this month) and merged leave ranges. Adding / editing staff and marking staff attendance stay on web.
- Reports (`src/features/staff/reports/`, legacy screen rewritten, takes `StaffModuleProps`): one view at a time behind a segmented control, in web order.
  - Warden: SLA · Occupancy · Attendance. Admin: Occupancy · Collections · SLA · Attendance.
  - SLA tiles are broken down by category and by category × assignee. Assignee names are "You / Unassigned / another staff member", because profiles can only be read by their owner.
  - Occupancy is per block with the `OccupancyBar` (bed tokens + icons). Admin also gets a property-total row.
  - Monthly attendance: month picker capped at the property month, lowest attendance first, shown 30 at a time.
  - Collections (admin only) is labelled "Collections only, not profit and loss". It has This / Last month IST presets, billed / received / refunded / rate / pending / overdue, the aging buckets, and paged unpaid invoices (`fn_aging_invoices`).
- Vacancy (`src/features/staff/vacancy/`, gated by `rooms_beds_view`): occupancy KPIs and bar (shares the reports occupancy cache entry), then either "Vacant beds" or "All rooms" (room state per web `roomState`). Block chips and room-number search filter in the DB, paged 20. Read-only.
- Activity: All / Attendance / Complaints / Gate / Mess chips with counts (`activityCounts` / `filterActivity` in `activity/model.ts`). A filter with no items shows "Show all activity".
- Warden Profile (`src/features/staff/profile/`, `src/schemas/staff-profile.ts` = web `wardenProfileEditSchema`):
  - `StaffProfileScreen`: header with photo (view / gallery / camera), Warden pill and Edit button. Contact & identity covers employee ID, role, tappable phone / email, assigned property and blocks, and the emergency contact. Additional details covers alternate phone, DOB (UTC formatter), gender, blood group and address.
  - `StaffProfileEditScreen`: the same fields and rules as web, per-field errors, DateField for DOB, chips for gender / blood group. Writes only the caller's own `profiles` row.
  - `app/warden/profile.tsx` and `profile-edit.tsx` are now thin wrappers.
- Registry / navigation:
  - `modules.ts` adds the staff, vacancy and messages modules. Messages has `roles: ["WARDEN"]`, and `visibleSecondaryModules(can, role)` filters on it, so Brief Quick access and the Profile & Settings rows show the gated modules for each role.
  - Routes: `/warden/brief/{staff,vacancy,messages,conversation}` and `/admin/operations/{staff,vacancy}`, with stack titles. `useStaffNavigator` gained `toStaffRoster / toVacancy / toMessages / toConversation`; the admin versions of the last two do nothing. Typed routes regenerated.
  - Reports route wrappers now pass `useStaffModuleProps()`.
- `notifications/routing.ts`: a warden CHAT_* notification or one with `conversation_id` opens that thread, otherwise the inbox. An admin chat notification has no target (not a participant).
- Keys / realtime: StaffDomain adds messages, staff-roster, reports, vacancy and profile. `live.tsx` subscribes to `messages` INSERT (domain "messages").
- Removed (no users left): `src/components/warden/ui.tsx`, `src/components/warden/WardenSkeletons.tsx`, `src/hooks/use-app-toast.tsx`, `src/components/student/ProfilePhotoSheet.tsx`, `src/lib/ops.ts`, `src/lib/complaint.ts` (Brief now uses `OPEN_COMPLAINT_STATUSES`) and `src/lib/staff-scope.ts`. Also removed the keys only they used: `warden.reports.*` except the title, `warden.profile.subtitle/loadError/dobHint/nameMin/notAuthenticated`, and the old `student.profilePhoto*` sheet keys.

**Decisions**
- Mark-read: opening a thread marks it read, and there is an explicit "Mark all as read" button. Web marks everything read when the panel opens; that was not copied, so unread markers stay until the warden acts.
- Messages is warden-only (as web). Admin has no inbox: RLS makes admins non-participants.
- Collections uses IST calendar months (web report-range.ts), not the property zone.

**Known gaps / deferred**
- No staff "start chat" (B8 parent-only, no web path). No attachments in the composer (TEXT only, as the web panel).
- `property_staff`, staff attendance, `rooms` and `beds` are not in realtime: the roster and vacancy refresh on focus / pull only.
- CSV export of reports, staff CRUD, staff attendance marking, and room / bed editing stay on web.
- Device QA not done: keyboard over the chat composer, calendar grid width, the date picker in profile edit.

### 2026-12-07 — Phase 3 — Mess management + Notices composer (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. en and hi have the same 3847 keys, including the new `staffMess.*` (114) and `staffNotices.*` (250) keys and `picker.timeNotSet/setTime/clearTime`; every literal and enumerated dynamic key used by the two modules exists. `warden.mess.*` and `warden.notices.*` were removed (no users left). No lint runner is installed, so lint was not run.

Live DB checked read-only:
- `backend_capabilities` is absent, so B7 (`publish-notice`) counts as not deployed; the composer runs on the contract §5.2 fallback.
- `notices`: insert policy = author + `can_manage_notices`; update = author or Hostel Admin; status / audience / category / priority checks; `trg_notices_guard_expiry`. `notice_recipients`: PK (notice_id, student_id), staff insert (author + can_manage_notices) and read only (no delete policy), `trg_notice_recipients_validate` (CUSTOM + ACTIVE/NOTICE_GIVEN students).
- Realtime publication has `notices` but no mess tables. `mess_menus` UNIQUE(property_id, menu_date, meal); feedback triggers lock a rated menu.

**What changed**
- Mess (`src/features/staff/mess/`, legacy `MessScreen` rewritten): week strip (Today, jump to a date, prev/next, per-day n/4), KPI tiles (day's meals, week, served vs expected, average rating), the day's four meal slots (empty slot with Add; planned card with status, special, serve time, notes, items, headcount expected/served/skipped, Feedback / Headcount / Edit / Delete), `MenuFormSheet` (meal, day on edit, serve time via the new `TimeField` primitive, special ≤ 120, items one per line; `messMenuFormSchema`), feedback sheet (average, face buckets, every rating with name and comment), headcount sheet. Edit and Delete stay disabled once rated (Phase 0 fix) and while ratings are unknown. Admin Operations hub's Mess segment now gets the scope props.
- `src/design/TimeField.tsx` (new, exported): native time picker (iOS compact, Android dialog, ±15 min fallback), optional/clearable.
- `src/lib/property-time.ts`: `toPropertyWallClock` / `fromPropertyWallClock`, so DateTimeField picks on the hostel clock.
- Notices (`src/features/staff/notices/`):
  - `model.ts`: web phases (ACTIVE / SCHEDULED / ARCHIVED), `canRestoreNotice`, `staffNoticesPermissions` (admin all; warden view with `notices`, create only when property-wide, edit/archive/restore/delete own notices), composer and restore time rules, visuals, B7 error codes → i18n.
  - `queries.ts`: head counts, the infinite list (phase / category / audience / search / sort in the DB, 20 a page, one or() tree), one notice, author name, default channels (`properties.settings`), channel availability / audience blocks / search / preview through B7 with fallbacks (In-app only; direct eligible-students read; local count; no blocks).
  - `mutations.ts`: publish / edit / archive / restore / delete via B7 when not known missing; on `NotDeployedError` or "unavailable" the §5.2 fallback: insert SCHEDULED with publish_at = now (5-minute scheduler), `id` = the compose intent's UUID so a retry hitting 23505 is a replay; CUSTOM = DRAFT → recipients (ON CONFLICT DO NOTHING) → SCHEDULED, draft discarded if recipients fail; updates guarded on the read status (0 rows → NOTICE_CHANGED); NOTICE_ALREADY_ARCHIVED on archive retry = success.
  - Screens: `NoticesScreen` (KPI tiles, search, filter sheet, phase chips with counts, FlashList, block-scoped read-only note, Create), `NoticeDetailScreen` (`?id=`: pills, message, audience / channels / when / expiry / author, Edit / Restore / Archive or Cancel / Delete with alerts + haptics), `NoticeComposeScreen` (new or `?id=`: title, message, category, priority, audience incl. selected residents picker, channels, publish now / schedule, expiry, read-only fields with reasons after sending, preview sheet → confirm).
- Routes: `wardenStack.noticeDetail/noticeCompose` (`/warden/brief/notice-*`), `adminStack.noticeDetail/noticeCompose` (`/admin/operations/notice-*`), thin wrappers with `useStaffModuleProps`; stack titles use `staffMess.title` / `staffNotices.*`. `useStaffNavigator` gained `toNoticeDetail` / `toNoticeCompose`. Typed routes regenerated.
- `notifications/routing.ts`: NOTICE_BROADCAST with `notice_id` opens the staff notice detail (warden needs `notices`), else the list.
- Realtime: `notices` added to the staff live channel (`live.tsx`, domain "notices").
- Removed (unused): `src/components/ui/TimePickerSheet.tsx`, the mess / notice skeletons in `WardenSkeletons.tsx`, `useMessMenusForDate` and the Mess row types in `src/lib/ops.ts`.

**Known gaps / deferred**
- B7 not deployed: the fallback sends In-app only, cannot target blocks or change a CUSTOM recipient list, and does not report delivery counts. Everything switches to B7 automatically once `backend_capabilities` lists it.
- Editing the property's default channels stays on web (admin settings).
- Mess tables are not in the realtime publication: the planner refreshes on focus / pull / mutation only. **[Done 2026-12-08, Collab / B24: mess tables published; staff B24 channel refreshes `mess-menus`]**
- Device QA (pickers on both platforms, keyboard over the composer) not done.

**Next step**: Phase 3 continues with the next module in V2-PLAN.

### 2026-12-07 — Phase 3 — Gate (approvals, scan, visitors, live feed) (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles. en and hi have the same 3515 keys, including the 304 new `staffGate.*` keys. Every literal `staffGate.*` key used in code exists, and so does every dynamic set (filters, views, tabs, chain, approver types, the 15 scan codes). Nothing was run on a device.

Live DB checked read-only:
- `backend_capabilities` is absent, so B2 and B3 count as not deployed. `fn_decide_gate_pass` and `fn_scan_gate_pass` do not exist.
- `fn_students_on_out_pass(p_property_id, p_date)` is SECURITY INVOKER (ACTIVE students; OUT without IN).
- `gate_events`: UNIQUE(tenant_id, idempotency_key), `ge_one_subject`, method QR/MANUAL. `trg_ge_curfew` sets `is_late`.
- `visitors` is NOT in the realtime publication. Profiles are self-only, so approver names can't be read. **[Done 2026-12-08, Collab / B24: `visitors` published; staff names come from `fn_property_staff_directory`]**

**What changed**
- `src/features/staff/gate/` replaces the 1464-line legacy `GateModule`:
  - `model.ts` holds the pure rules (web ports): `resolveGateAccess` (the web gate-access matrix: tabs, decide, scan, visitors, register, check, feed per event kind, overdue), pass and visitor visuals (ACTIVE past due reads as overdue), visitor IN/OUT rules, the approval chain, the staff timeline, overdue formatting, the QR parser, and the scan outcome codes, kinds and visuals.
  - `queries.ts`: paged server-side search for passes, visitors and the feed (name, admission number, room prefix, pass number, visitor name or phone); one pass, its history and its scans; currently out (`fn_students_on_out_pass`, overdue first, 60 s refetch); visitor counts; today's entry and exit counts; the host picker.
  - `mutations.ts`:
    - `useDecideGatePass` uses B2 when available, else a guarded direct update plus a `gate_pass_approvals` row.
    - `useScanGatePass` uses B3 (`gate-scan`, idempotency key, property pre-check) when available. Otherwise it reads the pass and compares sha256, then applies the B3 rules (expiry on OUT only, ALREADY_OUT, NOT_ACTIVE), inserts the gate event and does a guarded pass move. A retry in the same minute finishes an interrupted move and reports "Already recorded".
    - Visitor check IN/OUT writes a MANUAL event first, then the status. Register visitor checks that the host belongs to the property.
  - `scan-runner.ts`: one UUID per scan intent, reused only for retryable failures.
  - `components/`:
    - `QrScannerModal`: expo-camera, permission priming and Settings, torch, the OUT/IN switch, pause on background or result, haptics only.
    - `ManualScanSheet` (pasting the QR text fills both fields), `ScanResultCard`, `DecisionSheet` (reject reason required, at most 300).
    - `VisitorSheets` (detail with call and check IN/OUT; register with the host picker and an optional expected time), `GateRows`, `GateList`, `GateTabs`.
  - `GateScreen(StaffModuleProps & {initialTab?})`:
    - the tabs Approvals · Scan · Visitors · Feed, each shown by permission;
    - KPI tiles (pending, visitors today, visitors inside, entries, exits) that set the tab and filter, with "—" and retry on failure;
    - the overdue banner;
    - deep links `?tab=`, `?view=visitors-today` and `?passId=` (each applied once, then cleared; ignored when `initialTab` is set).
  - `GatePassDetailScreen` (pushed, `?id=`): summary, Approve/Reject, the student (call, open profile when `students_view`), the window, the approval chain, decision history, gate scans and the timeline.
- Routes:
  - `app/warden/(tabs)/gate/{index,pass,_layout}.tsx` and `app/admin/(tabs)/operations/gate-pass.tsx` are thin wrappers. The hub mounts `GateScreen` for the gate and visitors segments.
  - New `wardenStack.gatePassDetail` and `adminStack.gatePassDetail`, and `nav.toGatePassDetail`. Typed routes were regenerated.
- Brief: pass and overdue rows open the pass. Overdue KPI and "see all" open the Scan tab when the caller may scan.
- Notifications: a pass id opens the pass (`?passId=`). GATE_PASS_OVERDUE opens the Gate Scan tab when the caller may scan (warden: otherwise the Brief).
- `live.tsx`: a `gate_events` INSERT also refreshes `visitors`, because visitors are not in the publication and every check IN/OUT writes an event.
- Schemas: `gatePassDecisionSchema` and `gateScanSchema` in `src/schemas/gate-pass.ts`, and the new `src/schemas/visitor.ts`. `db.pending.ts` adds `rpcDecideGatePass` (B2) and `gateScan` (B3).
- Legacy removed:
  - `WardenScreenChrome.tsx`, `WardenFilterSelect`, `WardenGateCardSkeleton` / `WardenGateListSkeleton`, `KeyboardAwareView`;
  - the gate and visitor functions in `warden-mutations.ts` (only `bulkMarkAttendance` remains);
  - the gate and visitor hooks and types in `lib/ops.ts`;
  - the i18n keys `warden.gateScreen` and `warden.visitorsToday`.

**Decisions**
- The direct fallbacks send no SMS and write no audit row. Late SMS and the decision SMS need B2 and B3.
- Approver names show as "You" or the approver type, because profiles are self-only.
- "Currently out" lives on the Scan tab. Other tabs show an overdue banner that opens it.
- The admin Visitors segment is the Gate module opened on its Visitors tab.

**Known issues / next**
- Device QA is pending: camera permission flows, torch, scanning in low light, and the bottom-sheet keyboard on the register form.
- The Brief visitors KPI still opens the Visitors tab without the "today" scope (the navigator only carries `tab`).
- When B2 and B3 ship, the capability rows switch the paths automatically. Check the error-hint mapping against the deployed functions.

### 2026-12-07 — Phase 3 — Staff complaints (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles (exit 0, 5275 modules). en and hi have the same 3298 keys. All 158 literal `staffComplaints.*` uses exist in both, and so do the dynamic sets (status, chips, scope, sort). Nothing was run on a device.

Live DB checked read-only:
- complaints RLS: "complaints warden update" goes through can_manage_complaints, which is block-scoped for `complaints`. Admins have "complaints admin all".
- Triggers: status_transition (same map as web; CLOSED is system-only; RESOLVED → REOPENED only by the student or the override) and require_resolution_summary (at least 3 trimmed characters).
- There is NO audit trigger for staff status changes.
- `fn_complaint_tab_counts` is SECURITY INVOKER and `p_block_id` is text that accepts 'none'.
- `fn_admin_reopen_complaint(p_complaint_id, p_reason)`: reason 10–1000 characters; it writes the audit row and a comment.
- `can_override_reopen_complaint` exists. `fn_admin_update_complaint` (B22) is NOT deployed.
- Storage "complaint-media staff read" plus "documents warden read" / "documents admin all", so staff photo viewing works without B14.
- Realtime publication: `complaints` only (comments and documents are not in it). Profiles are self-only.

**What changed**
- `src/features/staff/complaints/model.ts` holds the pure rules (web ports):
  - statuses / visuals and the status chips, with groups (Open = OPEN + REOPENED + WAITING_FOR_STUDENT);
  - scope and sort presets, filters, `?status=` mapping (OPEN / PENDING → not resolved yet), count filters, Monday week start on the property clock;
  - the permission bag (warden: status = `complaints` within `manageBlockId`, students link = `students_view`, anonymous location hidden, "mine & unassigned"; admin: everything);
  - the transition map, `statusTargets`, the SLA pill, the timeline (with `reopened_at`), and error → i18n key mapping (B22 hints, trigger messages, override RPC).
- `src/features/staff/complaints/queries.ts`: the paged `v_complaints_feed` list, filtered, searched and sorted in the database, with priority buckets for "Highest priority" (web port). Also:
  - tab counts via `fn_complaint_tab_counts`;
  - one complaint, which shows the list copy as a placeholder;
  - reopened_at, bed code, resolved-by;
  - `can_override_reopen_complaint`, categories and blocks;
  - comments (polled every 30 s while focused) and photos (`documents`).
- `mutations.ts`:
  - `useSetComplaintStatus(role)`: an admin uses B22 when the capability is available and falls back on NotDeployedError. Otherwise it does a direct update guarded by `.eq("status", current)`, and a 0-row update is explained (status changed / outside your block).
  - The staff comment insert, and the reopen override RPC.
  - All of them invalidate the `complaints` domain.
- `ComplaintsScreen` is rewritten to take StaffModuleProps. It has:
  - KPI tiles (open / in progress / resolved this week / SLA breached; a tap applies that view; a failure shows "—" with retry);
  - search, and a Filters sheet (sort, show, priority, category, block, mine & unassigned);
  - status chips with live counts;
  - a FlashList with SLA pills, swipe to Start working / Resolve, and pull to refresh;
  - skeleton / empty / error states;
  - `?status=` and `?complaintId=` handling (both applied once, then the param is cleared).
- New `ComplaintDetailScreen` (pushed, `?id=`) shows:
  - the summary (copy number, status / priority / SLA / anonymous pills);
  - status actions, an outside-block banner, and for the admin "Assign or edit on the web";
  - the description, details (student → student detail when allowed, where, category, assignee, raised, SLA due);
  - resolution and rating, the timeline, photos (signed URLs + the pinch / swipe / share viewer) and the conversation with the staff reply box.
- `ComplaintStatusSheet` covers Start (a confirmation), Resolve (a summary of 3–2000 code points) and Reopen override (a reason of 10–1000, then a second confirmation), with haptics.
- Routes:
  - `app/warden/(tabs)/complaints/{index,detail,_layout}.tsx` and `app/admin/(tabs)/operations/{complaints,complaint-detail}.tsx` are thin wrappers;
  - `wardenStack.complaintDetail` / `adminStack.complaintDetail`;
  - `nav.toComplaints({status})` / `nav.toComplaintDetail(id)`;
  - the Brief KPI, see-all and row, Student detail and the admin dashboard use them;
  - typed routes were regenerated.
- Schemas: `resolutionSummarySchema` and `reopenOverrideReasonSchema` in `src/schemas/complaint.ts`. `db.pending.ts` has `adminUpdateComplaint` (B22).
- The shared photo grid / viewer prop was renamed `studentId` → `scopeId` (staff pass the property id), and `StarRow` is now exported.
- Legacy removed:
  - the old ComplaintsScreen body;
  - the unused hooks, types and consts in `src/lib/complaint.ts` (only `useComplaints` and `PENDING_COMPLAINT_STATUSES` are kept, for Reports and the Brief);
  - the complaint / comment skeletons in `WardenSkeletons.tsx`;
  - the unused `warden.complaintsScreen.*` keys (`priority` is kept for the parent screen).

**Decisions**
- A warden's status change is a direct RLS update (contract §5.2 B22 sanctions it). Web's service-role audit row (COMPLAINT_STATUS_CHANGED_BY_STAFF) is not written from mobile, because there is no DB audit trigger. Add a trigger, or have the warden path also use B22 when it ships. **[Done 2026-12-08, Collab / B24: `trg_complaints_audit_status` audits every status change in the DB]**
- Assign / edit / CLOSE stay on the web: B22 is not deployed and warden names are not readable client-side (profiles are self-only). The admin gets a WebBrowser link to `/admin/complaints?complaintId=`.
- Notifications still route to the list with `complaintId`, which pushes the detail, so Back lands on the list.

**Known issues / next**
- Comments are polled, not realtime (not in the publication). The assignee shows as "You" / "A staff member" / "Unassigned" (no names). **[Done 2026-12-08, Collab / B24: `complaint_comments` published (staff B24 channel); assignee names via the staff directory RPC]**
- When B22 ships, add an assign sheet (it needs a staff list RPC) and switch the warden status path to B22 for the audit.
- Device QA is pending.

### 2026-12-07 — Phase 3 — Attendance + Leave review (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles (exit 0, 5265 modules). en and hi have the same 3146 keys; all 135 literal `staffAttendance.*` / `staffLeave.*` uses and every dynamic set (status, lock, errors, remark quick picks, leave tabs / empty / count) exist in both. Nothing was run on a device. Live DB checked read-only: `review_leave_request(p_request_id, p_decision, p_rejection_reason)` is SECURITY DEFINER, granted to authenticated. It moves PENDING → APPROVED / REJECTED once (repeating the same decision is a no-op), needs can_edit_attendance in scope, refuses your own request, needs a reject reason of 3–500 characters, and approves only an ACTIVE / NOTICE_GIVEN stay (it writes ON_LEAVE attendance). `leave_requests` is not in the realtime publication.

**What changed**
- `src/features/staff/attendance/`: `model.ts` (pure rules: day-status precedence approved leave → out on pass → saved mark → not marked; lock reasons; block-scope rights; draft / diff helpers; filters; counts), `queries.ts` (scope RPCs per block, the whole roster read onto the device in 1000-row pages and filtered there, capped at 2000 residents since the review fixes, marks, on-leave, out-pass), `mutations.ts` (diff-save through `bulkMarkAttendance`, which keeps the Phase 0 leave re-query and chunking; clear in chunks of 100; typed `AttendanceWriteError`), components (roster row, remark / filters / row-actions sheets) and a rewritten `AttendanceScreen`.
- The screen has a date picker in property-local time, capped at today. Marking is today only (as on web). Clearing is allowed on any day and needs attendance_delete. Present / Absent / Late are the only marks; On leave is derived. Absent and Late need a remark (at most 500 characters). Mark all present skips locked rows. The draft is kept per date, so a midnight rollover never carries it over, and there are unsaved-change guards. It also has block / floor / room filters, summary chips bound to `?status=`, a pending leave card, banners for lookup failures with retry, and skeleton / empty / error states with pull to refresh.
- `src/features/staff/leave/`: model, paged queries (pending oldest first; decided newest decision first), `useReviewLeave` (RPC with an in-flight guard), `LeaveReviewList` (Pending / Approved / Rejected segments, swipe to approve or reject, a decision sheet with the reason required to reject, a read-only detail sheet, `?id=` focus) and `LeaveReviewScreen`.
- Routes: `app/warden/(tabs)/attendance/{index,leave,_layout}.tsx` are thin wrappers. Admin Approvals → Leave now uses `LeaveReviewList`; the old `LeaveApprovalList` / `usePendingLeave` were removed. The admin Operations hub renders the new `AttendanceScreen` and passes `status` through.
- Navigation: `nav.toAttendance(status?)` and `nav.toLeaveReview(id?)`. Brief Present / Absent KPIs open Attendance filtered (web `?status=`). There is a STAFF_SECONDARY_MODULES "leave" row, a warden Attendance tab badge (pending leave, attendance_edit only), and notification routing for leave (warden leave screen, admin Approvals `segment=leave`, `id`).
- Keys: new staff domains `leave` and `out-pass`. Gate realtime now also refreshes `out-pass`.
- Legacy removed: the attendance skeletons and `WardenSearchBarSkeleton` in `WardenSkeletons.tsx`, `useStudentsOnApprovedLeave` / `useStudentsOnOutPass` in `src/lib/ops.ts`, and `MANUAL_ATTENDANCE_STATUSES`. `.expo/types/router.d.ts` was regenerated (only the new leave route).

**Decisions**
- A draft plus diff-save replaces web's one-row-at-a-time marking, but keeps web's rules (today only, On leave never selectable, students on leave or out on a pass are locked).
- If the leave or out-pass lookups fail, every row is locked rather than risk overwriting ON_LEAVE.
- Warden permissions: mark = attendance_create or attendance_edit; clear = attendance_delete; review leave = attendance_edit; open a student = students_view. Admin has all of them.

**Known issues / next**
- The `BlockCheckRpc` cast in attendance `queries.ts` exists because the generated `_block_id` type is not nullable; remove it once the types are regenerated.
- Leave lists refresh on pull, after a decision and when stale (not realtime).
- The `warden.attendanceScreen.status.*` keys are still used by StudentDetailScreen. `approvals.leave.subtitle` is still used.
- The monthly attendance report / charts and CSV export (web only) were not built. Device QA is pending.

### 2026-12-07 — Phase 3 — Students + Student detail + KYC approvals (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles (exit 0). en and hi have the same 2985 keys; every literal `staffStudents.*` / `staffKyc.*` key and every dynamic set (statuses, moves, codes, sections, receipt states) exists in both. Nothing was run on a device. Live DB checked read-only: `fn_set_student_review_status` and `fn_staff_give_notice` are SECURITY DEFINER, granted to authenticated and called by web with the user JWT; `backend_capabilities` is still absent, so B5 / B11 / B12 count as not deployed.

**What changed:**
- **Students tab** (`staff/students/StudentsScreen.tsx`, warden + admin): views by `?view=` — directory (server-side search on name / admission ID / email / phone, status chips with live head counts, `?status=`, `?attendance=PRESENT|ABSENT` from the Brief as a clearable chip, FlashList paged with `range`, dues per page only with invoices_view, swipe-to-call), move-out notices (NOTICE_GIVEN / MOVE_OUT_INSPECTION, paged), KYC queue. Counts on the view switcher.
- **KYC** (`staff/kyc/`): `useKycQueue` (paged), `useKycPendingCount`, `useDecideKycDocument` (fn_decide_kyc_document; one decision per document in flight, refetch after), `signKycDocument` (60 s signed URL with the reviewer's session), `KycDocumentViewer` (images inline with memory cache only; PDFs via in-app browser on iOS, private cache copy + share sheet on Android, cleared on sign-out), `KycQueueList` (`list` / `embedded`; swipe right approves, swipe left asks for the reason the student sees). Used by the Students tab, the Brief (3 rows, "See all"), admin Approvals and the student detail KYC tab.
- **Student detail**: header pills (status, archived, app account, KYC), KPIs (dues, paid this FY, 30-day attendance, KYC x/y), sections Overview (stay, contact, academics, guardians with call), KYC (viewer + review), Stays, Fees (read-only invoices / payments, receipt share with payments_view), Attendance, Complaints (opens the complaint), Gate passes. Actions gated like web: change status (fn_set_student_review_status; reject needs 3–500 chars and is blocked while a bed is held), record move-out notice (fn_staff_give_notice, earliest date from notice period + lock-in on the IST calendar, like the RPC), edit (B11), link account (B5), record offline payment (B12), move-out continuation on web.
- **Record payment sheet**: invoice chips (payable statuses only), rupees → integer paise without floats, mode / reference / cheque date, confirm step, result with payment number and receipt status. One idempotency key per payment intent (same payload retried = same key; edited payload = new key). No optimistic update; finance + students refetch on settle.
- **Edit student** rewritten on B11 only (the direct `students.update` is gone): student fields + primary guardian (address limited to line1 / city / state / pincode). A guardian phone change asks for confirmation first (unlinked guardian: OTP-takeover warning per contract open point 7; linked: login phone unchanged). GUARDIAN_SCOPE_FORBIDDEN shows Continue on web.
- `db.pending.ts`: `confirmStudentAdmission`, `updateStudentDetails`, `updateGuardianDetails`, `recordCashPayment`. `students/mutations.ts` maps contract codes to `staffStudents.codes.*`.
- Routes: warden + admin students index / detail / edit are thin wrappers (`useStaffModuleProps` + `StaffModuleGuard module="students"`). `modules.ts`: students now needs `students_view` (web page refusal); KYC approvals and Move-out notices rows added to Profile & Settings / Brief quick access. Navigator: `toStudents({status}|{attendance})`, `toStudentsView`, `toKycQueue` (warden Students `?view=kyc`, admin Approvals `?segment=kyc`).
- Warden Students tab badge = pending KYC count. Admin Approvals uses `KycQueueList`; `useApprovalCounts(tenantId, propertyId)` uses the KYC head count.
- Notification routing: warden KYC → Students `?view=kyc` (Brief without students_view), MOVE_OUT_* → Students `?view=moveouts`, ADMISSION_* → Students `?status=APPLICANT`; admin MOVE_OUT_* / ADMISSION_* to the Students tab.
- Deleted: `KycApprovalList` + `useKycQueue` / `useDecideKyc` / `PendingKycDoc` in features/approvals, `WardenStudentDetailSkeleton`, `WardenKycQueueSkeleton`, `WardenListRowsSkeleton` / `WardenListRowSkeleton` and the `WardenListSkeleton` re-export.

**Decisions:**
- B5 / B11 / B12 actions are decided up front from `backend_capabilities` (hidden behind "… on the web" buttons while unavailable); a NotDeployedError at call time also falls back to Continue on web.
- Calendar dates ("YYYY-MM-DD") are formatted on UTC so they never shift a day; instants use the property timezone.
- The notice earliest date uses IST because the RPC does, even when the property timezone differs.

**Known issues / next:**
- Live B5 / B11 / B12 flows can't be exercised until the backend batch is deployed (capabilities table absent).
- `students` IS in the realtime publication (corrected in the Phase 3 review-fixes entry; `live.tsx` now listens to it). `documents` is not: KYC counts refresh on focus / pull / after mutations only.
- Device QA: swipe review, PDF open on Android (share sheet), payment confirm / retry, the guardian phone warning, the attendance deep link.

### 2026-12-07 — Phase 3 — Staff module foundation + Brief (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles (5241 modules). en and hi have the same 2675 keys, and every literal and dynamic `staff.*` / `inbox.types.*` key exists in both. Nothing was run on a device. Live DB checked read-only: `backend_capabilities` still absent; `attendance` unique on (student_id, attendance_date, session); `v_complaints_feed` is security_invoker and filters deleted_at; the gate_passes, visitors and gate_events (IN/OUT, `is_late`) status sets match the queries.

**What changed:**
- **`src/features/staff/`** is the home of every staff module. `staff-scope.tsx` holds one `StaffScope {kind, role, tenantId, propertyId, blockId, permissions}`, resolved once per role shell before the tabs mount. Warden: `WardenStaffScopeProvider` (app/warden/_layout.tsx) from the shell workspace plus the web warden-permissions port, with a role_assignments fallback for the property. Admin: `AdminPropertyProvider` (active property, all-true permissions, role HOSTEL_ADMIN). The legacy `useMyStaffProperty` / `useWardenPermissions` hooks now answer from the scope inside a shell, so the moved screens keep working unchanged.
- `keys.ts`: `staffKey(tenantId, propertyId, domain, …)` and `invalidateStaffDomains(qc, domains)`. `modules.ts`: the web StaffModuleGuard permission map, `canOpenStaffModule`, and `STAFF_SECONDARY_MODULES` (notices, mess, reports, activity), shared by Brief quick access and Profile & Settings. `components/StaffModuleGuard.tsx`: `StaffModuleGuard`, `StaffNoAccess`, `StaffNoProperty`.
- `shared/live.tsx`: one realtime channel per shell (`StaffLiveScope` in both tab layouts, unique topic per mount) on gate_passes, complaints, gate_events INSERT and attendance, filtered by property, debounced per domain. `useStaffRealtime` is a no-op under a covering scope. `shared/today.ts`: property-local day bounds and the shared attendance-day read.
- **Brief** (`brief/BriefScreen.tsx`) at web parity: greeting on the property clock; up to 8 KPIs (students, present with "unmarked = present", absent, pending complaints, pending passes, out now, overdue, visitors today, late returns), each gated by its module permission; quick access gated like web (scan needs gate_passes_view + edit + gate_events); Today's priorities panels for overdue out-passes, pending passes, pending complaints (priority icon + SLA pill), late returns, today's visitors, the mess link; KYC approvals (3 rows); the newest 5 activity items. Every read is a bounded server-side count or a capped list. Skeleton, error + retry per panel, pull to refresh (permitted reads only), 60 s clock tick.
- **Activity** moved to `activity/` (port of web warden-activity, property day, structured items translated in the UI). Deleted `src/lib/warden-activity.ts`, `WardenActivityIcon`, `KycApprovalQueue`, `WardenActivityFeedSkeleton`.
- Attendance, Complaints, Gate, Mess, Notices, Reports and Students screens moved (plain `mv`) into `src/features/staff/<module>/` as named exports. Every `app/warden/**` and `app/admin/**` staff route is now a thin wrapper: `useStaffModuleProps()` + `<StaffModuleGuard module=…>` + the module. The admin Operations hub renders the same modules in segments.
- Warden tab badges (complaints, gate) and the admin dashboard KPIs use the Brief queries, so the same keys serve all three.
- Profile & Settings lists the secondary staff modules the role may open.
- Notification routing: new kinds gateEvent (GATE_EVENT / LATE_ENTRY), overdue (GATE_PASS_OVERDUE), chat; warden routes for new pass, new complaint, late return, KYC submitted, leave (attendance `?panel=leave`), admin routes for gate feed and overdue; `present.ts` labels and icons for the 6 new types.
- `useNow` moved to `src/hooks/use-now.ts` (notices re-exports it).

**Decisions:**
- A Brief KPI or panel is hidden when its module permission is off (web shows it and RLS returns an empty 0, which reads as "all clear").
- The Mess link is gated on mess_menus (web shows it and the route then 403s).
- Present / Absent KPIs still open Students `?attendance=` (the Attendance tab does not read params yet).
- `invalidateStaffDomains` runs next to the legacy invalidations in the moved screens until each module switches to `staffKey`.

**Known issues / next:**
- Moved screens still use legacy internals (WardenSkeletons, `components/warden/ui`, WardenScreenChrome, BlurredOverlays, legacy query keys); refactor per module, then delete those components.
- Complaints must read `?complaintId=` and Attendance `?panel=leave` (routing already sends them).
- Staff, Vacancy and Messages modules and staff chat routing are not built.
- Device QA: realtime reconnect after background, badges, pull to refresh, the guard panels.

### 2026-12-07 — Phase 2 — Completeness gaps vs web student portal (uncommitted, branch v2)

`tsc --noEmit` exits 0, `check-theme-tokens` passes, `expo export --platform android` bundles (5220 modules), en/hi have the same 2573 keys and every literal key used by the changed files exists in both. Nothing was run on a device. Live DB checked read-only: `backend_capabilities` still does not exist (`to_regclass` null); bucket `complaint-media` allows only image/jpeg, image/png, image/webp (2 MB); the live complaint documents are all images.

**What changed (2 real gaps closed):**
- **Complaint photo save / share** (web ComplaintAttachments "Download"): the full-screen `ComplaintPhotoViewer` has a Share button (top right, iOS `Share` / Android `Share2` glyph, ≥44pt, busy spinner, synchronous in-flight ref). New `src/features/complaints/share.ts`: signs a fresh 60 s URL with the student's session (`signComplaintPhoto`, now exported with a `seconds` argument; same documents + complaint-media RLS read as web `signComplaintAttachmentDownload`), downloads with expo-file-system `File.downloadFileAsync` into `Paths.cache/complaint-share/`, then `Sharing.shareAsync` (the share sheet is the phone's save path: "Save Image" / Photos / Files / Drive). Errors show inline in the viewer (a toast would sit under the Modal), `complaints.photos.share*` keys.
- The shared copy is kept only until the next share or sign-out: `clearSharedComplaintFiles()` runs before each share and in `signOutCompletely` (deleting right after `shareAsync` would break Android receivers that read the file after the sheet closes).
- **Hostel Help** (`app/student/(tabs)/complaints/help.tsx`, web HostelHelpScreen + HelpResources): intro ("How can we help you?"), shortcut tiles (Raise a complaint with `complaints` edit, My complaints → `router.dismissTo(studentTab.complaints)`, Contact hostel → scrolls to the office card and sends screen-reader focus to its header), then Categories, FAQ, **Helpful resources** (Notices → `studentStack.notices`, Gate pass rules → `GatePassRulesSheet` in place, Mess & meals → Mess tab, Fees & payments → Fees tab; each only with that module's `view` permission after the bag loads), and the office contact card last (web order). `complaints.help.hero*/raise*/mine*/contactShortcut*/res*` keys.

**Decisions:**
- View-only students get two shortcut tiles, not web's "Categories" tile: the categories list is the next section of this same screen.
- No per-attachment non-image handling: the bucket only accepts images, so every complaint attachment is a photo (if that changes, the grid and viewer need a file row like web's FileText).

**Gaps rejected (contract-mandated fallbacks, not mobile work):**
- Agreement signing (B4), refund request (B20, D7), rejected KYC re-upload (B9): mobile already implements the native flow behind `useBackendCapability` and the contract §5.2 fallback (Continue on web / hidden action). Signing directly would skip the first invoice; a direct refund insert without B20 leaves the S1 hole open; a re-upload without B9 cannot supersede the REJECTED row. These become native the moment the B-batch is deployed; no app change needed.
- OS push (B16): Phase 6 per V2-PLAN; `device_push_tokens` is not live, the in-app inbox covers it.

**Known issues / device QA:**
- Share sheet presented from inside the full-screen RN Modal (iOS should present over the top view controller; verify), "Save Image" on iOS and Photos/Files on Android, the inline error under the top bar in landscape.
- Fees PDFs from `printToFileAsync` are still left in the cache until the OS purges it (unchanged, out of scope).

### 2026-12-07 — Phase 2 — Review fixes (uncommitted, branch v2)

**What changed:**
- `useStudentSelf` (src/lib/student-queries.ts) now throws on a PostgREST error from the `students` read and the `allocations` read, so the screens' `isError` and Retry branches can be reached. A failed read no longer gets cached as "no record" or "no allocation", and a complaint can no longer be filed with block, room and bed all null. The optional `profiles.avatar_path` fallback still treats a failure as "no photo".
- Home:
  - `canWriteGatePass` waits for the permission bag to load.
  - A failed KYC read shows a danger banner, "Couldn't check your KYC status", with a Retry button, instead of the "KYC Required" banner and the "Upload KYC" action.
  - Pull to refresh also refetches KYC, and `refreshing` now includes `menus.isRefetching`.
  - Only a first-load failure blocks the whole screen; cached data survives a failed background refetch.
  - The greeting uses the hour on the property's clock (`minutesNowInTimezone(tz)`).
- Fees double taps:
  - `usePayInvoice.start` has a synchronous `payingRef` lock, so one order is created and checkout opens once.
  - `RefundRequestSheet.submit` has an `inFlight` ref that is cleared in `onSettled`, so it inserts one PENDING_APPROVAL row.
- `useChangeProfilePhoto`: if the `students.photo_path` update fails after the upload, the uploaded file is deleted (live policy "avatars self delete"). Once `students` points at the file, a later `profiles` failure keeps it. `pickPhoto` does nothing unless `profile` edit is allowed and the permission bag has loaded.
- `useDismissNoticeAlerts` now takes the notice, not just its title. It matches `payload.notice_id` when present (B7). Without it, the title AND body must match, and the row's `created_at` must fall between 5 minutes before and 60 minutes after the notice's `published_at ?? created_at`. Same-titled alerts of other notices are no longer deleted.
- New design primitives:
  - `KeyValueRow` (`@/design`): flexible label column (basis 34%, at most 40%), stacks the label over the value when the font scale is above 1.3, `trailingAccessibilityLabel`, `valueAlign`, `layout="stacked"`, `density`. It replaces the five ad-hoc detail rows in complaints/detail, gate-pass/detail, fees/invoice, fees/receipt and fees/refund. The complaint "Resolve by" row now announces Overdue / On track.
  - `ChoiceChip` (`@/design`): moved out of complaints. It replaces `DurationChip` (gate pass) and `YearChip` (fees); the year row is now a `radiogroup`.
  - `statusBadgeLabel(t, status)`: the translated label a StatusBadge shows.
- Profile accessibility:
  - `InfoItem.trailingA11y`: "Locked" on Student ID and "Verified" / "Unverified" on the login email are now announced.
  - The KYC document rows announce their status.
  - The account status is spoken translated.
  - The KYC card summary is hidden while KYC loads or after it fails.
- Complaint detail pull to refresh also refetches the conversation (shared cache entry with ComplaintConversation), the resolved-by label and the bed code.
- Return key: the complaint title "Next" now focuses the description (`submitBehavior="submit"`). The multiline gate-pass reason no longer shows "Next".
- i18n: `studentHome.kycCheckErrorTitle` and `studentHome.kycCheckErrorBody` added to en and hi.

**Decisions:**
- **Fees "today" stays on the PROPERTY clock, not IST.** The live `fn_mark_overdue_invoices` (checked read-only) marks OVERDUE when `due_date < (now() AT TIME ZONE coalesce(properties.timezone,'Asia/Kolkata'))::date`. Mobile's `usePropertyToday` therefore matches the DB job exactly. Web's `istToday()` comment ("the clock the daily OVERDUE job uses") is stale. Every live property is on Asia/Kolkata today, so web and mobile agree.
- Profile-edit haptics were not changed: `notify.success`, `notify.error` and `notify.warning` already fire the matching haptic (src/design/Toast.tsx). The review finding was a false positive.

**Known issues:**
- The refund insert still has no idempotency key. The synchronous lock covers double taps on one device only; ask for a client `idempotency_key` when B20 lands. **[Done 2026-12-08, Collab / B24: `refunds.client_request_id` + replay hint; `useRequestRefund` sends one key per intent]**
- The complaint new and detail screens call `haptics.success()` and then `notify.success()`, which vibrates twice. This was already the case before this change and was left alone.
- `src/components/student/RoomAllocationSheet.tsx` still has its own `DetailRow` (shared legacy component, not in the review scope).

### 2026-12-07 — Phase 2 — Notices, Profile, Change password, permissions, Home polish, cleanup (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles. en and hi have the same 2548 keys, and every literal and dynamic key used by the new notices, profile and password files exists in both. No route was added, so typed routes were not regenerated. A node script checked the pure rules: notice active/expired, grouping (pinned urgent, today, this week, earlier), the Home top four, device read state (7-day baseline, mark one, mark all), expiry info, search; profile draft → validation (schema over every field, strict checks only on changed fields, a legacy value does not block), write payload, visible fields, mobile formatting and `tel:` links, PIN response parsing, academic years, live checks; and `changePasswordSchema`. Nothing was run on a device.

Live DB checks (read-only):
- `students`: "students self read" = `can_student_view_profile`, "students self update" = `can_student_edit_profile` (own row + `student_profile_edit`). `fn_students_guard_self_update` refuses staff columns; `fn_students_identity_unique_guard` raises 23505 for a duplicate phone or email. `profiles`: self read/write (`auth.uid() = id`) with a phone-uniqueness trigger.
- `guardians` is readable only by staff and the guardian's own profile, so a student cannot read guardian names (web's student profile has no guardian section either).
- `notices`: "notices read published in tenant" needs tenant membership + `can_student_view_notices` (module + verified KYC). There is no read-state table, and the NOTICE_BROADCAST payload is `{ title, body }` with no notice id.
- Notification event types in use: ADMISSION_APPROVED, COMPLAINT_*, FEE_*, GATE_PASS_*, KYC_*, LEAVE_REQUEST_*, MOVE_OUT_*, NOTICE_BROADCAST, PAYMENT_RECEIPT, REFUND_*, STAFF_INVITE, SUPPORT_*, VISITOR_GATE.

**What changed:**
- **`src/features/notices/`** (new): `keys.ts` (`[tenantId, propertyId, "notices", …]`, `isNoticeEvent`), `model.ts` (pure: priority/category, active and expiry, groups and pins, the Home top four, search, device read state), `read-state.ts` (per user + tenant JSON file in the document directory, `useSyncExternalStore`, first-use scope created without writing during render), `queries.ts` (web's feed rules: PUBLISHED, not deleted, ALL/STUDENTS audience + CUSTOM recipients when readable, not lapsed, limit 50; a 30 s clock; property day key; detail with a feed placeholder; realtime on `notices`; opening a notice dismisses unread bell rows with the same title) and `components.tsx` (priority pill, New pill, meta line, NoticeCard).
- **Notices screens**: `home/notices.tsx` rebuilt (search, priority segments with counts, unread count + Mark all as read, grouped list, skeleton/empty/no-match/error states, pull to refresh) and `home/notice-detail.tsx` rebuilt (priority, category, posted and expiry on the property clock, full selectable body; marks read). Both check `notices_view` and stay KYC-gated. The student tab layout subscribes to notice realtime; the global notifications listener invalidates the notice feed on NOTICE_BROADCAST.
- **Profile**: `src/schemas/student-profile.ts` (web `studentSelfProfileSchema` + the field validators, messages as i18n keys); `src/features/profile/model.ts`, `queries.ts`, `components.tsx`. `app/student/profile.tsx` rebuilt as web's header (photo with View / Gallery / Camera / Remove, name, Student ID, status pill, Building | Block | Room) + `?tab=personal|academic|kyc|security`. `app/student/profile-edit.tsx` rebuilt as a per-section form (`?section=personal|academic|emergency|address`): web's live checks, chips for gender, blood group and academic year, course suggestions, DOB picker (age 10–100), PIN → city and state. Saves are web's direct RLS updates to `students` + `profiles` (0 rows → "not allowed", 23505 → field error), no optimistic update. Photo: picked image → JPEG ≤ 2 MB → `avatars/{userId}/…` → `students.photo_path` + `profiles.avatar_path`; shown through signed URLs.
- **Change password** (`app/change-password.tsx`, every role): `changePasswordSchema` added to `src/schemas/auth.ts` (web rules). Show/hide toggles, errors under each field, a live rules checklist and an advisory strength pill. The current password is re-verified with the auth email. An OTP-only account (no email) now sees an explanation instead of a form, because web refuses it and the login screen has no phone + password sign-in.
- **Home** (`home/index.tsx`): Fees and Gate pass cards now wait for verified KYC, as Mess, Attendance and Notices already did (web `kycComplete && can(module)`). Before this, Fees and Gate pass showed empty "all clear" or "no pass" cards because RLS returned nothing. The notice board uses the new feed (pinned first, newest four, New pill). Quick actions are KYC- and permission-aware (Upload KYC while unverified; Fees, Gate pass with `gate_passes` edit, Complaint with `complaints` edit, Request leave, Notices, Profile), kept to an even count of up to six.
- **Permissions**: Profile needs `profile_view` (editing and the photo need `profile_edit`, otherwise the "Editing is turned off" note). The Profile & Settings sheet links the identity card to Profile only with `profile_view`. `notifications/routing.ts`: NOTICE_BROADCAST with a `notice_id` opens that notice (today's payloads have none → list), and ADMISSION_APPROVED → Profile › Academic (`profile_view`).
- **Removed** (grep showed nothing else used them): `src/components/student/{NoticeListCard,AvatarCompletionRing,DateCalendar}.tsx`, `src/lib/student-profile-dates.ts`, `src/lib/phone.ts`, the old notice hooks and date/greeting helpers in `src/lib/student-queries.ts`, and the student-only helpers in `src/lib/student-profile.ts` (only the staff `uploadProfileAvatar` is left). `ProfilePhotoSheet`, `BlurredOverlays`, `RoomAllocationSheet` and `KeyboardAwareScroll` stay because warden or Home screens still use them.
- **i18n**: new `notices`, `profile` and `password` namespaces, plus `studentHome.actions.{kyc,leave}` (en + hi).

**Decisions:**
- Notice read/unread is device-local (per user + tenant), because the DB has no read state and the broadcast has no id. On first use, notices from the last 7 days count as unread.
- B11 `fn_update_student_details` is staff-only and refuses students, so the student's own edits use web's direct RLS updates.
- The PIN lookup calls India Post's public endpoint directly, sending only the 6-digit PIN. Web goes through a server function to the same service.
- Guardians are not shown on Profile: web doesn't show them, and RLS hides them from students.

**Known gaps / next:** device QA (photo picker and camera, keyboard on the edit form, notice realtime, OTP-only password state). There is no unsaved-changes prompt on the edit form. A notice deep link is used only once the backend sends `notice_id` in NOTICE_BROADCAST.

### 2026-12-07 — Phase 2 — Complaints tab (uncommitted, branch v2)

`tsc --noEmit` exits 0. `check-theme-tokens` passes. `expo export --platform android` bundles. en and hi have the same 2335 keys, and every literal and dynamic key used by the complaints files, the room sheet and the Mess link exists in both. Typed routes were regenerated for `/student/complaints/new`, `/detail` and `/help`. The pure rules were checked with a node script: reopen window and time left, can-rate, filter groups and counts, Medium only as the default, topic → category, compact number search, priority sort, the timeline (resolved and reopened), the error mapping, the tenant-scoped photo path and the key predicates. Nothing was run on a device.

Live DB checks (read-only):
- Student policies: insert, read and update on `complaints` (`can_student_edit_complaints` / `can_student_view_complaints`: own row + `student_complaints_*` + verified KYC), `complaint_comments` insert and read, and `documents` complaint insert and read.
- Storage: `complaint-media` is private, 2 MB, jpeg/png/webp, with the "student insert own" and "read own" policies.
- Triggers: number, SLA (MEDIUM or null → the category default), auto-assign, lifecycle (`reopen_until` = resolved + 48 h), guard_self_update (a student may only reopen) and the status transition (CLOSED → REOPENED is admin-only).
- Notifications: COMPLAINT_MESSAGE and COMPLAINT_RESOLVED_SUBMITTER, with `complaint_id` in the payload.
- Realtime: `complaints` is in the publication; `complaint_comments` and `documents` are not.
- Missing: B10 `fn_discard_own_failed_complaint` is NOT deployed, and there is no "Room change" category (each property has Other, Furniture, Cleanliness, Plumbing, Mess/Food, Electrical, Security and Wifi/Internet).

**What changed:**
- **`src/features/complaints/`** (new):
  - `keys.ts` is import-free: `[tenantId, studentId, "complaints", …]`. Signed photo URLs use their own `"complaint-media"` domain. Categories and the office contact are keyed per property. Also `isComplaintQueryKey` and `isComplaintEvent`.
  - `model.ts` is a pure port of web's status, priority, category, format, filters and `buildComplaintTimeline`.
  - `photos.ts`: camera or library photos are re-encoded to JPEG (edge ≤ 2048 px, about 900 KB target, 2 MB hard limit). Each photo is uploaded to `{tenant}/{property}/{complaint}/{epoch}-{i}-{name}` and registered with a `documents` insert (verification NOT_REQUIRED, no `.select()`). The B10 rollback is here too.
  - `queries.ts` holds the reads (the v_complaints_feed list and detail with a list placeholder, `reopened_at`, the resolved-by label, bed code, attachments, signed URLs (300 s, re-signed 60 s early, memory cache only), comments (30 s poll while focused), categories and the office contact) and `useComplaintsRealtime`. Writes: create (sets `created_by`), add photos, comment, reopen (`eq status RESOLVED` + select, then the reason as a comment) and rate (`is rating null` + select). No write is optimistic.
  - `components.tsx` and `PhotoViewer.tsx`: an RN Modal with its own gesture root, horizontal paging, pinch (1–4x), pan while zoomed, double-tap 2.5x, previous/next buttons for screen readers and the `mediaOverlay` chrome.
- **`src/lib/storage-upload.ts`** (new): the native Storage upload task, taken out of the KYC upload. `kyc/upload.ts` now delegates to it with the same behaviour.
- **`src/lib/db.pending.ts`**: B10 wrapper `discardOwnFailedComplaint`.
- **`src/schemas/complaint.ts`** (new): form (title 3–160, description 5–4000, optional priority, anonymous), comment (1–2000) and rating (1–5, comment ≤ 1000). Messages are i18n keys.
- **Screens** (Complaints tab Stack, `unstable_settings` initialRouteName index):
  - `index` (rebuilt): New complaint and Categories & help buttons, a view-only banner, Open / In progress / Resolved count tiles that act as filters, search, All · Open · In progress · Resolved segments (Cancelled only when one exists), a filter sheet (priority, category, sort), rows → detail. Skeleton, error and empty states and pull to refresh. `?new=1[&category][&topic]` forwards to the form.
  - `new`: category picker sheet with description, default priority and target time; title; description with a counter; priority chips; up to 3 photos; anonymous switch; the allocation note; `?category=` / `?topic=`. On success it replaces itself with the new complaint.
  - `detail`: summary (number copy, status and priority pills, status meaning with reopen time left), overdue banner, reopen prompt and sheet, info card (location from block, room and bed code; resolve by with Overdue / On track), timeline, photo grid → viewer, conversation (bubbles + composer), rating card or your rating.
  - `help`: categories (tap → form with that category), the "Not sure? Other" hint, office call / email, FAQ.
  - All are KYC-gated.
- **Wiring:**
  - routes (`studentStack.complaintNew/Detail/Help`).
  - Notification routing: a student `complaint_id` opens the detail, else the tab.
  - The realtime handler invalidates complaint keys on COMPLAINT_*.
  - The tabs layout has one `complaints` channel.
  - The tab badge uses the new list query.
  - Home "Raise complaint" → tab `?new=1`.
  - Mess "Raise a complaint" → form with `topic=mess` (now also needs complaints edit).
- **Room sheet** (`RoomAllocationSheet`, rebuilt on the design Sheet): allocation rows and a status pill. "Request a room change" opens the form with `topic=room-change` (complaints view + edit + verified KYC); otherwise it shows an "ask the office" note. It no longer inserts a complaint itself.
- **Deleted:** `useMyComplaints`, `useComplaintComments` and `useComplaintCategories` from `src/lib/student-queries.ts`, `src/components/student/StudentSkeletons.tsx` (no callers left) and the HeroUI complaints screen.
- i18n: new `complaints.*` namespace in en + hi.

**Decisions:**
- No cancel / withdraw: web has none, and the DB guard refuses every student status change except a reopen inside the window. CLOSED can't be reopened by a student (admin override only).
- Room change (plan D2): no live category exists, so `topic=room-change` picks a room-change-like category if a hostel adds one, else "Other". It pre-fills the title and shows an info banner.
- Photo rollback (contract §B10 / §5.2): if the FIRST photo fails, B10 is called. When it discards, the error is shown and the form is kept for a retry. When B10 is not deployed or refuses (which is today), the complaint is kept, the student is told, and the detail offers "Add photos" (only while active, under 3 photos, and B10 not available). Later photos failing keep the complaint (web).
- The conversation is "realtime" through the COMPLAINT_MESSAGE notification plus a 30 s poll, because `complaint_comments` is not in the publication. Status changes come through the `complaints` channel. **[Done 2026-12-08, Collab / B24: student thread listens on `complaint_comments` when B24 is live; the poll stays as the pre-B24 fallback]**
- Resolved-by: "Hostylia support" for a super admin, else the profile name if RLS allows, else "the hostel team".

**Known issues / next:**
- Device QA:
  - pinch, pan and swipe conflicts in the viewer (Android Modal gesture root, landscape);
  - camera permission denial copy;
  - HEIC from the iOS library through the manipulator;
  - upload on slow mobile data;
  - the composer and rating comment above the keyboard in the detail;
  - VoiceOver / TalkBack on star radios and filter chips;
  - Hindi lengths in the segments.
- B10 not deployed: a failed first photo leaves a photo-less complaint, which the student fixes from the detail. Once B10 ships, the retry path takes over by itself (`useBackendCapability("B10")`).
- Profiles are self-only under RLS, so "Resolved by <name>" usually falls back to "the hostel team".
- Unused legacy i18n keys left: `student.complaints*` and `student.roomSheet*` except the labels the room sheet still uses (not removed, to avoid churning the translation files).

### 2026-12-07 — Phase 2 — Mess tab (uncommitted, branch v2)

`tsc --noEmit` exits 0, `check-theme-tokens` passes, `expo export --platform android` bundles (5203 modules), en/hi have the same 2001 keys and every literal + dynamic key used by the mess, Home and home-cards files exists in both. The pure rules (serving order, Served / Upcoming / Later, the rating window incl. untimed meals, the feedback target, hero summary, week / special / history, faces, the Zod schema) were checked with a node script. No new routes. Nothing was run on a device. Live DB checked read-only: `mm_student_read` (PUBLISHED + a student row at that property + `can_student_view_mess` = `student_mess_view` + verified KYC), `mmi_scoped`, `mf_student_read` / `mf_student_insert` (`can_student_edit_mess` = own student + `student_mess_edit` + verified KYC), `mess_feedback_rating_check` 1..5, UNIQUE (mess_menu_id, student_id), `mess_menus_meal_check` (BREAKFAST/LUNCH/SNACKS/DINNER/OTHER), no trigger on `mess_feedback` (the rating window is client-side only, as on web), no opt-out / skip table, no mess table in the realtime publication, no mess notification event types.

**What changed:**
- **`src/features/mess/`** (new): `keys.ts` (import-free: `messKeys` = `[tenantId, propertyId, "mess", "today" | "week" | "history", today]` and `[tenantId, studentId, "mess", "feedback"]`, `isMessQueryKey`), `model.ts` (pure port of web `meals.ts` + the `MealFeedbackCard` window / target logic + the `MessHero` summary; meal tones: Breakfast warning, Lunch success, Snacks brand (web violet has no token), Dinner info, Other neutral; `formatServeTime` formats the wall-clock time without a zone shift), `queries.ts` (`usePropertyClock` = property tz + today + minute-of-day, ticking on the minute and on app foreground; today / week (today … +7) / history (last 14 days) menu reads; own ratings (newest 200); `useSubmitMessFeedback` = web's direct `mess_feedback` insert, errors mapped to `MessFeedbackError` codes, pending until the ratings re-read, never optimistic), UI split (2026-12 Liquid Glass): `glass-bits.tsx` (meal label/glyph hooks, MealWell, ServeTimeLine, RatingChip, GlassCardTitle, InlineError), `today-hero.tsx` (MessTodayHero), `today-cards.tsx` (TodayMenuCard, WeeklySpecialCard, MealTimingsCard), `feedback.tsx` (MealFeedbackCard, RateMealSheet; 1–5 stars), `menu-list.tsx` (MenuDayList, RatingAside), `meal-photo.ts` (MEAL_PHOTO). MessHomeCard was removed (Home uses its own glass MealCard). **`src/schemas/mess.ts`**: rating 1..5, comment trimmed ≤ 500, empty → null.
- **Mess tab** (`app/student/(tabs)/mess/index.tsx`, rebuilt): native segmented Today · Week · History (URL state `?view=`). Today: hero (meal count + "Lunch served · Dinner next" on the property clock), today's menu (meal icon + tone, title, serve time, items, the warden's note, Served / Upcoming / Later pill, your rating, "Rate <meal>" on meals inside the window), "How was today's food?" (web target meal + four faces → rating sheet; thanks + rated pills + next meal to rate; view-only banner without `mess` edit; Raise a complaint when `complaints_view`), this week's special (next titled menu in tomorrow … +7), meal timings. Week: today … +6 grouped by day. History: last 14 days with your rating or "Not rated" (read-only, as web). Skeleton / error + retry / empty states everywhere, pull to refresh, refetch on focus when stale. Still KYC-gated.
- **Rating sheet:** faces as a radio group, optional comment with a counter, Send (haptics, success toast). The rating window is re-checked on the property clock at send time; "already rated" (23505) closes the sheet with a warning and re-reads; RLS 42501 / session / generic errors show inline.
- **Home:** the mess card is now `MessHomeCard` on the shared today query (same cache entry as the tab) and the property clock ("Up next" = the next meal by serve time, "Served" pills), shown only with `mess_view` AND verified KYC (web `showMess`), with error + retry. The old device-hour heuristic (`MEAL_ENDS`) is gone.
- **Deleted:** `MessTodayCard` (+ its constants) from `src/features/student/home-cards.tsx`; `useMessMenusToday` and `useMyMessFeedback` from `src/lib/student-queries.ts` (old keys `["student-mess-menus"]`, `["my-mess-feedback"]`); the HeroUI star-rating mess screen.
- i18n: new `mess.*` namespace in en + hi.

**Decisions:**
- Web has no meal opt-out / skip, no mess cut-off or lock for students and no mess announcements beyond the menu's title / notes, so none were invented. "Special" = web's "This week's highlight" (next titled menu); the warden's `notes` are also shown on today's rows (web shows them only on the highlight). MESS-category notices stay in Notices.
- Rating window exactly as web: today only, served (serve time passed) or an untimed meal the web rule allows; one rating per meal; faces 5/4/3/1. Web rates one target meal at a time; mobile also offers "Rate" on any other meal that the same rule allows (served or open, and not yet rated). That is the same set web reaches one after another.
- Writes need `mess` edit after the permission bag has loaded (absent key = allowed). RLS checks permission, ownership and KYC again.
- The Phase 0 staff mess lock (`trg_block_mess_menu_edit_with_feedback`, plan §1 #10) is untouched; the warden mess screen was not changed.
- No Profile & Settings row and no notification routing: Mess is a tab, and no notification type refers to mess.

**Known issues / next:**
- Device QA: native segmented control with Hindi labels, the rating sheet over the tab bar with the keyboard (iOS 26 / Android), face buttons at large text sizes, VoiceOver / TalkBack on the radio faces and the day headers, `Intl` serve-time formatting in Hermes for hi-IN.
- The rating window depends on the device clock read in the property timezone; a wrong device clock can open or close it early (web has the same limit, the DB has no check).
- Unused legacy i18n keys left: `student.mess*`, `studentHome.mess.*` (no callers; left to avoid churning the translation files).

### 2026-12-07 — Phase 2 — Leave, Attendance, Give notice (uncommitted, branch v2)

`tsc --noEmit` exits 0, `check-theme-tokens` passes, `expo export --platform android` bundles, en/hi have the same 1899 keys and every literal + dynamic key used by the new files exists in both. Typed routes regenerated (`/student/attendance`, `/student/leave`, `/student/leave-detail`, `/student/give-notice`). Pure rules (month grid, summary merge, day aggregation, leave + notice schemas, earliest move-out date) checked with a node script. Nothing was run on a device. Live DB checked read-only: `request_leave` / `give_notice` (SECURITY DEFINER; both use the caller's JWT, which is all web's server functions do), `review_leave_request`, `fn_notify_leave_event` / `fn_notify_move_out_event` (student rows: `LEAVE_REQUEST_SUBMITTED/APPROVED/REJECTED`, `MOVE_OUT_NOTICE_SUBMITTED`, `MOVE_OUT_COMPLETED`, payload `leave_request_id` / `allocation_id` + `student_id`), `leave_requests` policies (student read = `is_owning_student`, NO student update), constraints (PENDING/APPROVED/REJECTED, reason 3–500, remarks ≤ 1000, no-overlap exclusion on PENDING/APPROVED), `attendance` status/session checks, `att_student_read` (= own + `student_attendance_view` + KYC), `v_attendance_monthly_summary` (security_invoker, groups by block), `allocations student read` (= `can_student_view_profile`). Realtime publication: `attendance` yes, `leave_requests` / `allocations` no.

**What changed:**
- **`src/design/DateField.tsx`** (new primitive, exported from `@/design`): date-only native picker on "YYYY-MM-DD" keys (iOS compact SwiftUI DatePicker, Android Material 3 dialog behind a chip, ±1 day steppers without @expo/ui). Keys map to a local noon Date, so the device zone never moves the day.
- **`src/features/attendance/`**: `keys.ts` (import-free: `attendanceKeys`, `leaveKeys`, `moveOutKeys` = `[tenantId, studentId, "attendance" | "leave" | "move-out", …]`, `is*QueryKey`, `isLeaveEvent`, `isMoveOutEvent`), `model.ts` (web STATUS_META port: colour + icon per status, OUT_PASS uses the brand tone because web's violet has no token; Monday-first month grid; day aggregation with "worst session wins"; summary merge identical to web parent `useAttendanceMonthSummary`), `queries.ts` (view + month rows, `useAttendanceRealtime`), `components.tsx` (MonthSwitcher, AttendanceSummaryCard, AttendanceCalendar, AttendanceLegend, AttendanceDayCard, AttendanceHomeCard). Reusable by the Phase 5 parent screen.
- **`src/features/leave/`** (`model.ts`, `queries.ts`, `components.tsx`) + **`src/schemas/leave.ts`**: list (newest 50), detail (placeholder from the list cache), `useRequestLeave` → `request_leave` RPC with RAISE-message → code mapping (`LeaveWriteError`, inline field errors), the request sheet (From / To DateFields from the property's today, 90-day cap, non-blocking overlap hint, reason / remarks).
- **`src/features/move-out/`** (`queries.ts`, `components.tsx`) + **`src/schemas/move-out.ts`**: open allocation with notice fields, `useGiveNotice` → `give_notice` RPC (`GiveNoticeError`, server earliest date parsed from the message), `NoticeStatusCard`, `GiveNoticeSheet` (earliest = max(today, today + notice period, lock-in) like web; native Alert confirm before submit), `MoveOutHomeCard`.
- **Screens (outer student Stack, scroll-edge headers):** `app/student/attendance.tsx` (month switcher capped at the property's current month, summary, calendar + legend, selected-day sessions with the warden's reason, newest 3 leave requests + Request leave), `leave.tsx` (`?new=1` opens the form; status filter with counts; "on leave today" banner; note when the stay is not ACTIVE / NOTICE_GIVEN), `leave-detail.tsx` (status card, facts, rejection reason, timeline, attendance note), `give-notice.tsx` (rules card: notice period, lock-in, earliest date → Give notice; or the submitted notice / inspection stage; or "stay not active" / "no stay").
- **Home:** "Attendance & Leave" card (this month's %, Request leave, View attendance) when `attendance_view` + KYC verified; "Give notice" ghost button under the room card while the allocation is ACTIVE (web: on the Room tile); move-out notice card once NOTICE_GIVEN / MOVE_OUT_INSPECTION.
- **Profile & Settings sheet:** Leave + Attendance rows (`attendance_view`), Give notice row (`profile_view`, stage as the value).
- **Notifications:** student `leave_request_id` / LEAVE_REQUEST_* → leave detail (else Leave list, `attendance_view`); MOVE_OUT_NOTICE_* → Give notice (`profile_view`), MOVE_OUT_COMPLETED → Home. The realtime handler invalidates leave + attendance keys on LEAVE_* and move-out keys + `student-self` on MOVE_OUT_*.
- i18n: `attendance.*`, `leave.*`, `moveOut.*`, `account.items.{leave,attendance,giveNotice}` in en + hi.

**Decisions:**
- Both writes call the existing RPCs directly: web's `requestLeave` / `giveNotice` server functions only forward the student's own JWT, so this is the same path, not a new privileged one. No backend contract item covers them.
- Gates follow web: Attendance and Leave need `attendance_view` + verified KYC (web shows leave on the KYC-gated attendance page inside `StudentModuleGuard module="attendance"`); Give notice is NOT KYC-gated (web shows it on Home) and needs `profile_view` only because that is what the allocations RLS needs.
- `request_leave` files the leave for the caller's NEWEST active student row. Before calling it the app reads that row and refuses (`otherStay`) if it is not the active workspace's student, so a multi-hostel student can never file leave into the other hostel. If the row is unreadable the RPC decides.
- The form adds only DB rules web does not check client-side (90-day cap) and web's own rules (start ≥ today, end ≥ start, reason 3–500, remarks ≤ 1000, earliest move-out date). Overlap is a hint, the DB exclusion constraint decides.
- Give notice asks for a native confirmation first: a notice is submitted once and cannot be withdrawn.

**Known issues / next:**
- Device QA: DateField on iOS 26 / older iOS / Android (min / max clamping, Hindi locale), the calendar grid at large text sizes and on small screens, VoiceOver / TalkBack on calendar cells, the leave sheet and give-notice sheet over the outer stack, the native Alert confirm.
- `request_leave` / `give_notice` compute "today" in Asia/Kolkata; the app uses the property's timezone. They differ only for a non-IST property (the server message then gives the right date, which the form adopts).
- `request_leave` picks the newest active student row (see Decisions); a real fix needs an RPC that takes the student id.
- Not built: cancelling a leave request and withdrawing a move-out notice (web has neither; no policy or RPC allows them), attendance CSV export (web ExportButton), the "last 30 records" history list (the month calendar covers it).

### 2026-12-07 — Phase 2 — Fees + Pay + Receipts + Refunds (uncommitted, branch v2)

`tsc --noEmit` exits 0, `check-theme-tokens` passes, `expo export --platform android` bundles (5174 modules), en/hi have the same 1704 keys and every literal key (plus the dynamic `fees.modes.*`, `fees.pay.errors.*`, `fees.refunds.errors.*`, `fees.documents.errors.*`, `fees.refunds.statusBody.*`, `fees.filters.*`, `fees.invoices.emptyFilter.*` families) used by the fees files exists in both. Typed routes regenerated (`/student/fees/invoice|payments|receipt|refunds|refund`). Nothing was run on a device. Live DB checked read-only: `invoices_student_read`, `payments_student_read`, `refunds_student_read` / `refunds_student_insert`, `porders_student_own`; `refunds_status_check` (DRAFT, PENDING_VERIFICATION, PENDING_APPROVAL, APPROVED, PROCESSING, COMPLETED, REJECTED, FAILED, CANCELLED); `fn_refunds_guard_amount` (live = not REJECTED/CANCELLED/FAILED); `can_student_view_finance` (own student + permission + KYC verified); only `invoices` is in the realtime publication; `documents` has NO student read policy for RECEIPT rows; `backend_capabilities` still missing (so B20 = unavailable).

**What changed:**
- **`src/features/fees/`** (new): `keys.ts` (`[tenantId, studentId, "fees", …]`, `isFeesQueryKey`, `isFeesEvent` for REFUND_/PAYMENT_/FEE_), `model.ts` (pure rules: web fee-status categories, overdue on the property date, summary/pay target, year filter, payment/refund visuals colour + icon, refundable balance, refund timeline, rupee-string → paise parser without floats), `queries.ts` (invoices list/detail, payments list/detail, payment confirmation poller, refunds, refundable payments, refund insert with mapped DB errors), `checkout.ts` (razorpay-create-order call, PayError codes, simulation detection, native SDK detection + lazy import), `WebCheckoutModal.tsx` (moved from `RazorpayCheckoutModal` + `buildRazorpayCheckoutHtml`; now hands `upi:`/app schemes and `intent://` to `Linking`), `documents.ts` (receipt / invoice PDF on the device: web finance-pdf HTML → `expo-print` A4 → `expo-sharing`), `components.tsx` (pills, hero, invoice/payment/refund rows, `usePayInvoice`, confirmation + simulated + unavailable sheets, `RefundRequestSheet`, web link button).
- **Fees tab** (`app/student/(tabs)/fees/index.tsx` + `_layout.tsx` Stack): hero (total due, overdue/pending counts), quick actions (Pay → next payable invoice, Receipts, History, Refunds), next-due card, status segmented filter with counts + billing-year chips (UI only, web has no period filter), invoice cards with Pay, webhook note, skeleton / error / stale / not-linked / empty states, pull to refresh, KYC gate.
- **Invoice detail** (`fees/invoice.tsx`): status + balance + Pay, facts (issued, due, period, room/bed), amount breakdown (subtotal, discount, tax, late fee, total, paid, deposit adjusted, refunded, balance), void reason, payments on it → receipt, "View all receipts", notes, Share invoice PDF.
- **Payments / receipts** (`fees/payments.tsx`, `?mode=history|receipts[&invoiceId=]`), **receipt detail** (`fees/receipt.tsx`: copy number, refunded banners, test-payment marker, invoice link, Share receipt PDF for received payments only).
- **Refunds** (`fees/refunds.tsx`, `fees/refund.tsx`): intro + action, list → detail with status timeline (requested → deposit check → decision → processing → refunded / failed / rejected / cancelled) and decision reason. The Request action needs `finance` edit (after the bag loads) AND B20 available; otherwise a read-only list with "Request on the website" (contract §5.2).
- **Pay:** native `react-native-razorpay` (types in `src/types/react-native-razorpay.d.ts`) through `razorpay-create-order`; after "success" the confirmation sheet polls `payments` by `payment_order_id` for a received status (backoff 2-15 s, 90 s timeout → "Still confirming" + Check again), and an `invoices` realtime channel re-checks at once. Cancel / failure: toast + re-read fees now, at 4 s and 12 s. Missing native module (Expo Go, web, old build): a sheet offering the website or the in-app WebView checkout, both confirmed by the webhook. Simulation (D11): test sheet in non-production builds, a "not completed, contact the office" warning in production.
- **Wiring:** Home and the tab badge read `useStudentInvoices` from `features/fees/queries`; the agreement gate invalidates the fees keys; the notification realtime handler invalidates fees keys on REFUND_/PAYMENT_/FEE_ events; Student deep links: `refund_id` → refund detail (else Refunds), PAYMENT_* `payment_id` → receipt (else receipts list), `invoice_id` / FEE_* → invoice detail (else Fees tab), all gated on `finance_view`. Profile & Settings sheet: new "Refunds" row (Undo2, `finance_view`).
- `printColors` added to `src/theme/tokens.ts` (PDF-only palette matching web finance-pdf; never used in RN views).
- **Deleted:** `src/lib/student-payments.ts`, `src/components/student/RazorpayCheckoutModal.tsx`, and `useStudentInvoices` / `formatInr` / `INVOICE_STATUS_LABEL` from `src/lib/student-queries.ts`.

**Decisions:**
- Receipts are rendered on the device (web parity: web builds the PDF in the browser and never calls `generate-receipt` for students). Students cannot read stored RECEIPT rows in `documents` (no RLS policy), so "open the stored file" is not possible without a backend change.
- No deposit ledger for students: web does not show one.
- The client never marks anything paid: only a webhook-written `payments` row (CAPTURED / PARTIALLY_REFUNDED / REFUNDED) ends the confirming state. No optimistic money updates anywhere.
- Refund insert is the direct RLS insert from contract B20 (refund_number "", PENDING_APPROVAL, ORIGINAL_METHOD, initiated_by = uid); amount ≤ refundable is checked in the form and again by `fn_refunds_guard_amount`.

**Known issues / next:**
- Device QA needed: native Razorpay on the new architecture (dev build), UPI intent hand-off on Android, cancel codes (Android 0 / iOS 2), WebView checkout UPI intents, `printToFileAsync` + share sheet on both OSes, the confirmation sheet over the tab bar, Hindi labels in the segmented control.
- Refund request is hidden until B20 is deployed (`backend_capabilities` missing live); the insert has no idempotency key (a double tap is blocked by a synchronous in-flight ref, added in the review fixes, and the DB amount guard, not by a key).
- `EXPO_PUBLIC_RAZORPAY_KEY_ID` is unused (the key comes from the Edge Function); removed from `.env.example` on 2026-12-08 (Phase 7 QA fixes). Old `student.fees*` i18n keys are now unused and left in place (`feesPayNote` removed).

### 2026-12-07 — Phase 2 — Gate pass (uncommitted, branch v2)

`tsc --noEmit` exits 0, `check-theme-tokens` passes, `expo export --platform android` bundles, en/hi have the same 1441 keys and every literal key used by the gate-pass files exists in both. Typed routes regenerated (`/student/gate-pass/detail`). Nothing was run on a device. Live DB checked read-only: `gate_passes` policies (`gp_student_insert`, `gp_student_cancel`, `gp_student_own_read`), triggers (`fn_gate_passes_guard_self_update` lets a student change only `status → CANCELLED` and `qr_token_hash`; `fn_gate_passes_no_parent_approval`; `fn_gate_pass_number`), the `gp_expected_after_out` check, `fn_check_gatepass_curfew` (default 21:00, property timezone), `fn_scan_overdue_gate_passes` (APPROVED + past `expected_in_at` + never out → EXPIRED), `gate_passes` in the realtime publication, `backend_capabilities` still missing.

**What changed:**
- **Web parity source:** `student.gate-pass.index/$id.tsx` and `src/components/student/gate-pass/*`. Web has NO pass types (day out / night out), no min/max duration, no curfew or overlap validation and no parent step (removed 2026-11-27; the DB rewrites PENDING_PARENT). The form rules are reason 3–200, destination ≤ 200, both times required, back after out. The app adds none of these as rules.
- **`src/features/gate-pass/model.ts`** (rewritten): `STUDENT_PASS_COLUMNS` + typed `StudentPass`, web filter buckets (`all/pending/approved/rejected`, DRAFT counts as pending, cancelled/expired only under All), `CANCELLABLE_STATUSES`, `isScannablePass`, `isOverduePass`, `isLeaveWindowOver` (APPROVED past `coalesce(qr_expires_at, expected_in_at)`: the gate refuses OUT), `isLateReturn`, hero title + description (web wording, rejection reason), a port of web `buildGatePassTimeline` (submitted → legacy parent step → warden approved/rejected (time from `gate_pass_approvals`)/waiting → left → returned / overdue / returned late → cancelled/expired), curfew helpers.
- **`src/features/gate-pass/queries.ts`** (rewritten): keys `[tenantId, studentId, "gate-passes", list|detail|approvals, …]`, QR `[tenantId, studentId, "gate-pass-qr", passId]`, settings `[tenantId, propertyId, "gate-pass-settings"]`. Reads now throw on error (the old `useMyPasses` swallowed errors; it is removed from student-queries). Create = web `createGatePass` insert (adds `created_by`, returns the row; RLS/23514 errors mapped). Cancel = web update with `.in("status", CANCELLABLE)`, writes the row into the detail cache and drops the QR. QR = web `reissueGatePassQrToken` as ONE statement (`update qr_token_hash … in ('APPROVED','ACTIVE')`); `gcTime: 0` so a fresh token is issued each time the pass is opened (web: once per page load), shared by the list card and the detail while both are mounted, plus "Get a new code". Tokens now come from `expo-crypto getRandomBytes` (the old `randomHex` in `src/lib/sha256.ts` used `Math.random` and is deleted). Payload `{"id","t"}`, hash = sha256 hex: exactly what web `scanGatePass` and B3 `fn_scan_gate_pass` verify. `useGatePassesRealtime(studentId)` (one channel, mounted in the student tabs layout) invalidates only the "gate-passes" keys, never the QR. `usePropertyGateSettings` reads `properties.settings.curfew_time` + `timezone`.
- **Gate Pass tab** (`app/student/(tabs)/gate-pass/index.tsx`): Request + Rules actions, view-only note (`gate_passes` edit off), current pass card (times, alerts, QR when `canWrite` and scannable; taps to detail), "My requests" with a native segmented filter, icon rows to detail, "20 most recent" note, skeleton/error/empty states, pull to refresh, `?new=1`. The dead inline KYC banner is gone (the screen is KYC-gated).
- **Pass detail** (`app/student/(tabs)/gate-pass/detail.tsx`, `studentStack.gatePassDetail`, scroll-edge header): status card, alerts, QR card, details (copy pass number via new `expo-clipboard`), timeline, Cancel (confirm sheet, danger button, haptics), not-found / error / skeleton.
- **Sheets** (`components.tsx`): `GatePassRulesSheet` (web rules + the property curfew, "(default)" when unset), `CancelPassSheet`, request sheet: no minimum date (web has none), non-blocking "time has already passed" and "you already have an open pass" hints, a "hostel time" summary, the decision-alert sentence only when B1 is live.
- **Times** are shown on the property's clock: `useFormatters(timeZone?)` / `makeFormatters(locale, timeZone?)` (backward compatible). Home's gate-pass card passes the property tz and opens the pass detail.
- **Notifications:** STUDENT `gate_pass_id` / `pass_id` → pass detail (`?id=`), else the tab.
- `expo-clipboard ~57.0.2` added via `expo install`.

**Decisions:**
- No Edge Function exists or is needed for student create/cancel/QR: web does all three with the student's own JWT (RLS + guard trigger), so the direct writes are the same path, not a new privileged one.
- QR only for students with `gate_passes` edit (web canWrite), and only after the permission bag has loaded (an absent key means "allowed").
- Pass times are displayed in the property timezone; the pickers stay on the device clock (web uses the browser clock). The form summary shows the result on the hostel clock.
- Status visuals keep the Phase 1 mobile map (ACTIVE = info DoorOpen "Out now", COMPLETED = success "Returned"); DRAFT added (neutral FilePen).

**Known issues / next:**
- Device QA: QR rotation between the list card and the detail, the realtime refresh on a warden decision / gate scan, `expo-clipboard` on both OSes, native segmented control with Hindi labels, the cancel sheet over the tab bar, VoiceOver on the timeline and rows.
- If the device timezone differs from the property's, the picker shows device time while the pass shows hostel time (the summary line makes this visible).
- No "download pass" (web saves a PNG that stops working on the next rotation); a screenshot does the same.
- Late entries after curfew (but before the expected time) are only known from `gate_events.is_late`, which the student screen does not read; "Returned late" covers the expected-time case only.
- Unused i18n keys left: `gatePass.kycRequired`, `gatePass.history`, `gatePass.loadErrorBody`, `gatePass.showAtGate`, `gatePass.timeline.*`, `student.gatePassQR*` (no callers; left to avoid churning the translation files).

### 2026-12-07 — Phase 2 — Agreement gate + KYC gate + KYC documents (uncommitted, branch v2)

`tsc --noEmit` exits 0, `check-theme-tokens` passes, `expo export --platform android` bundles, en/hi have the same 1316 keys and every new literal key exists in both. Typed routes regenerated (`/student/kyc`). Nothing was run on a device. Live DB checked read-only: `accept-agreement` EF and `fn_register_kyc_document` are NOT deployed, `backend_capabilities` does not exist, bucket `kyc-documents` = private, 5 MB, jpeg/png/webp/pdf; `documents` is not in the realtime publication.

**What changed:**
- **Agreement gate** (`src/features/student/AgreementGate.tsx`, text + hash in `src/features/student/agreement.ts`, hash verified equal to web `254e2bec`): replaces the whole student shell while the newest non-deleted agreement is not SIGNED. Shows the exact English v1 text web shows, the template version, an English-only note and the recorded fingerprint. Consent checkbox unlocks only after the text is scrolled to the end (or fits); Accept lives in a glass bottom bar with a signing state. Signing is B4 `accept-agreement` only; success toasts the first-invoice outcome (created/exists → "ready in Fees", failed → "issued by the office"), `already_signed` counts as success. Envelope codes map to localized errors (FORBIDDEN, NOT_FOUND, NOT_SIGNABLE, RATE_LIMITED, UNAUTHORIZED) with "check again" where useful. VOID/DECLINED show "cannot be signed" up front. Sign out and the workspace switcher stay reachable. The gate query now fails closed (ShellError + Retry) instead of letting a read error through.
- **B4 fallback changed to the contract (§5.2):** the Phase 0 direct `agreements` update is removed (it signed without creating the first invoice). When B4 is not deployed the gate shows "Signing is not available in the app yet" + Continue on web (`/student/home`) + "I've signed it — check again".
- **KYC gate** (`src/features/student/kyc/components.tsx` `StudentKycGate`): web rule — every student route except Home/Profile/KYC/Settings renders a lock panel INSTEAD of the screen (the screen never mounts) until `is_student_kyc_verified` (D8) is true; fails closed (skeleton while loading, Retry on error). Wrapped: Fees, Gate pass, Mess, Complaints tab roots, Notices, notice detail (`export default …Route`). The panel shows the overall state badge, the web hint per state and "Go to KYC documents" (needs `profile_view`). Home's KYC banner gained the same action.
- **KYC documents screen** (`app/student/kyc.tsx`, outer Stack, scroll-edge header): status card (shield + StatusBadge + web descriptions), submitted documents (type, file name, date, per-document StatusBadge, rejection reason, Re-upload), upload card: type radio list with per-type formats, Camera / Photos / Files, preview, size, validation, byte-progress bar, "Saving…" phase, error banner with Retry, pull to refresh, skeleton/error/no-record/no-access states. Read-only (`profile_edit` off) shows a note. Web rules: one document is enough; the form locks once anything is PENDING/VERIFIED.
- **Pipeline** (`src/features/student/kyc/upload.ts`, rules in `rules.ts`): images (camera, library, or an image from Files) are re-encoded to JPEG ≤ 2400 px, quality stepped down to ≤ 1.5 MB target / 5 MB hard limit; PDFs (where the type allows) are sent as-is. Upload = expo-file-system `createUploadTask` POST to the Storage REST endpoint with the user's JWT (web: supabase-js) at `{tenant}/{property}/students/{student}/{TYPE}/{epoch}-{safe name}`. Register = B9 (`registerKycDocument` in db.pending.ts; new `PendingRpcError` carries `code` + `hint`, hints localized, trigger 23514 messages shown as-is); B9 not deployed → direct `documents` insert (contract fallback). Idempotent retries: one storage path per (file, type) intent, 409 Duplicate = uploaded, hint-less 23505 = registered.
- **`src/lib/backend-capabilities.ts`** (contract §0.6/§5.1): `useBackendCapability(key)` from `backend_capabilities`, session-cached, missing table = nothing deployed.
- **Query keys:** KYC is `[tenantId, studentId, "kyc", "verified" | "documents"]` (`kycKeys`, `isKycQueryKey`); a KYC_* notification INSERT invalidates them (no realtime on `documents`). `useStudentPermissions` now keys `[tenantId, userId, "student-permissions"]` on the ACTIVE workspace's tenant (fixes the known `useResolvedRole().tenantId` issue; reads the store directly to avoid a post-login require cycle).
- **Shell:** Profile & Settings "KYC documents" row (gated `profile_view`, overall state as value); notification routing STUDENT `kyc` → `/student/kyc`; `studentStack.kyc`; status map `verified`/`not_required`/`not_submitted`; i18n `studentKyc.*`, `agreement.*`, `account.items.kyc`, `design.status.{verified,not_required,not_submitted}` in en + hi.

**Decisions:**
- B9 supersedes only REJECTED documents of the SAME type (web: all). So when a rejected document exists the type picker offers only the rejected type(s); another type would leave the rejected row live and keep `is_student_kyc_verified` false forever (and the form would then lock on the new PENDING row).
- Without B9 a rejected re-upload is blocked BEFORE any upload (capability check), with Continue on web (`/student/profile?tab=kyc`), because students have no storage delete policy and an unregistered object would be orphaned.
- The agreement text is never translated; Hindi gets a translated note that the English text is what is accepted.
- Tabs stay visible while KYC is locked (NativeTabs triggers never change after mount); the locked screen explains why. Web shows a lock icon on nav items instead.

**Known issues / next:**
- Device QA: upload task to Storage REST (headers, 409 on retry, progress events), HEIC/large photos through ImageManipulator, Android document-picker URIs, the glass bottom bar over the agreement on iOS 26 / Android, scroll-to-end on small screens and large text, VoiceOver on the radio list and progress bar.
- Live today: B4 and B9 are not deployed, so students sign the agreement on the web, and a rejected KYC document is re-uploaded on the web.
- `is_student_kyc_verified` looks at the user's NEWEST student row, not the workspace's (multi-tenant students); the overview never shows "verified" unless the RPC agrees.
- The inline KYC banners/disabled states inside Fees, Mess, Complaints and Gate pass are now unreachable (the gate wraps them); drop them when those screens are rebuilt in later Phase 2 steps. Staff code still invalidates the old `["kyc-complete"]` key (no-op; Phase 3).
- Unused legacy i18n keys: `student.agreementCheck/Body/Accepting/Signed/SignedOn/Pending/NoRecord/Version`, `student.agreementGateDesc`.

### 2026-12-07 — Phase 1 — Review fixes: splash/theme/locale boot, a11y, gating, routing (uncommitted, branch v2)

`tsc --noEmit` exits 0, `check-theme-tokens` passes, `expo export --platform android` bundles (5127 modules) and `expo config` shows the dark splash block. Nothing was run on a device.

**What changed (15 review findings; all accepted, one only partly):**
- Boot: `src/lib/splash.ts` holds the native splash from `app/_layout.tsx` module scope. Two gates must open before it hides: "boot" (ThemeBootstrap applied the saved theme and language) and "launch" (the index gate resolved or the biometric lock is up, `RoleShellGate` resolved, or the `(auth)` layout, not-found, `/notifications` or `/change-password` mounted). A 6 s safety timer hides it regardless. `ThemeBootstrap` renders nothing until boot is done, and it keeps the native root background (`expo-system-ui`) on `palette[scheme].background`, following the in-app override and OS changes. `app.config.ts` has a `dark` splash (`#070B18`).
- Language (D1) is now persisted: `src/i18n/preference.ts` (`hostylia.locale` in SecureStore). It is restored at boot and saved from the Profile & Settings switch.
- Gate-pass QR: only the QR itself sits on the white tile. Skeleton and error/Retry are on the themed card, and the error has an icon. Only the QR wrapper is an `image`, so Retry is focusable again.
- `ListRow` has a new `trailingAccessibilityLabel`, appended to the default label. It is passed for the refund amount, leave "Pending", the brief late pill and visitor status, gate-pass history status, and string-valued settings rows.
- iOS tab badges use the new `navColors.*.iosBadgeBackground` (red-600 in both schemes), because iOS always draws white badge text.
- Student Home: the notices section and its read only run with `notices_view`. "Request a pass" (quick action and card CTA) needs `gate_passes` edit + KYC. The Gate Pass tab clears `?new=1` once loading settles, even when the student cannot request.
- Parent Home: the local raw-enum `StatusBadge` is gone (design `StatusBadge`). Dues show a `TonePill` (warning "Payment due" / success "All clear") with an icon.
- i18n: the complaint form placeholders moved into keys, and `auth.platformTagline` is translated in hi.
- Notification routing: admin refund → Approvals `segment=refunds`. New kinds `kyc` (KYC_*: admin Approvals `kyc`, warden Brief) and `leave` (LEAVE_REQUEST_*: admin Approvals `leave`). The header table is updated.
- `useComplaints` is `enabled` only with a property, student or assignee scope, and opens no realtime channel without one (this fixed the warden badge and the brief/complaints/reports/activity leak while the property resolves).
- `useStudentSelf` and the student agreement gate follow the active workspace's `studentId`. Keys are `["student-self", studentId]` and `["student-agreement-gate", userId, studentId]`. The prefix invalidations still match.
- KYC swipe-approve uses `mutateAsync` per decision, so every decision reports its own toast.
- Parent chat realtime topic is now `messages:${id}:${useId()}`.
- Headers: new `useScrollEdgeScreenOptions()` (iOS transparent small-title header, so the system scroll-edge glass shows; Android stays opaque). It is applied ONLY to pushed screens whose every state lives in one auto-inset scroll view: student notices, notice detail, student profile, parent complaints.

**Decisions:**
- The splash is held through the launch gate, not just theme, and is bounded by a safety timer so it can never stick.
- Android frosted top app bar: rejected for now. native-stack cannot blur on Android, and a see-through bar without blur over scrolling content reads worse than the solid Material bar.
- The other pushed screens keep the opaque header because their loading, no-permission or form states are non-scrolling views that would sit under a transparent bar. These are warden mess, notices, reports, activity, student-detail and student-edit (and the admin re-exports), student profile-edit and change-password. The inline tab roots with a fixed toolbar stay opaque by design.

**Known issues / next:**
- Device QA is needed for: no theme or language flash on a cold start, dark splash on both OSes, no light flash during transitions and keyboard resize, the scroll-edge glass on the four screens, iOS badge contrast, VoiceOver/TalkBack reading the trailing labels, and QR Retry focus.
- To move the remaining pushed screens to the scroll-edge header, first put their loading and empty states inside the auto-inset scroll view.
- `useStudentPermissions` still keys on `useResolvedRole().tenantId`, not the active workspace (pre-existing; Phase 2).

### 2026-12-07 — Phase 1 — Hex-literal and legacy-chrome sweep (uncommitted, branch v2)

`tsc --noEmit` is 0 errors and `check-theme-tokens` passes. en and hi both parse, have the same 1199 keys, and every literal `t("…")` key in app/ and src/ exists in both. Nothing was run on a device.

- **Colour literals.** app/ and src/ outside `src/theme/tokens.ts` went from 260 hex literals, 3 `rgba()` and 4 named Tailwind colours (`bg-black`, `bg-white`) to 0 of each.
  - The 7 SVG illustrations read `useIllustrationColors()`. The palette is `illustrationColors` in tokens.ts: light keeps the original artwork, dark maps it onto navy surfaces.
  - Parent Complaints, Fees, Attendance and Gate pass use `StatusBadge` / `TonePill` (colour + icon + i18n label) instead of hex chip maps. The parent complaint priority dot, which was colour only, is now a flag pill with the translated priority.
  - The camera scanner toggle and the avatar upload veil use the new `mediaOverlay` tokens. Modal and photo veils use `bg-scrim`.
  - The Razorpay WebView page now takes its ground, text and "Opening Razorpay…" label from the theme and i18n. The checkout modal header is translated and uses a 44pt close `IconButton`.
- **Legacy colour API removed.** `colors.ts` no longer has the light-only `colors` export, the `muted`-as-fill alias or the opaque `*Soft` fills (and `legacySoftFills` is gone from tokens.ts).
  - The warden screens and TimePickerSheet now use `tone*Bg` fills, and `default` for neutral fills.
  - Text and icons on those fills moved from the solid status colours to the tone foregrounds (`toneSuccess` …) so light mode meets AA.
- **Dead code deleted (each grepped for importers first):**
  - Files: `LoginBackground`, `student/SignOutDialog`, `ui/LiquidGlassToast` (deprecated shim), `warden/WardenTowerMark`, `theme/fonts.ts` (Fraunces), and the `src/components/EmptyState.tsx` shim. Its 9 importers now use `@/design`.
  - Components with no callers: `WardenSectionCard`, `WardenStatusChip`, `WardenFilterChips`, `WardenEmptyState`, `WardenErrorState`, 4 Student Home / gate-pass skeletons and 7 warden skeletons.
- **Status map.** `out_pass` (info, DoorOpen) and `not_marked` (neutral) were added, with `design.status.out_pass` / `not_marked` in en and hi. `passStatusVisual(status)` was split out of `passVisual` in `src/features/gate-pass/model.ts` for screens that only load the status column.
- **i18n.** Added `auth.signupConfirmEmail` (hi), `student.checkoutTitle` and `student.checkoutOpening`.

**Decisions:**
- The illustrations stay, as V2-PLAN §2 says, even though nothing imports them yet. Use them in EmptyState via `illustration={<FeesIllustration />}`.
- Media chrome over a camera preview or photo is not themed, so `mediaOverlay` holds fixed black and white values.
- The parent Fees screen keeps its wording: an ISSUED invoice reads "Due" and a part-paid one "Partial" (`design.status.due` / `partial`).

**Known issues:**
- `@expo-google-fonts/fraunces` is still in package.json, but nothing imports it now. Remove it with `npx --yes bun@1 remove @expo-google-fonts/fraunces`, which also changes the lockfile.
- These are not dead code but are still legacy, and Phase 2–4 should move them:
  - `BlurredOverlays` → `Sheet`.
  - `useAppToast` → `useNotify`.
  - `StudentSkeletons` / `WardenSkeletons` → the design Skeleton presets.
  - `WardenKpiCard` / `WardenFilterSelect` / `WardenSearchBar`.
  - HeroUI Typography in access-pending and not-found (the HeroUI Buttons there, in web-handoff and in the index gate moved to `@/design` Button on 2026-12-08, Phase 7 QA fixes).
- These i18n keys have no callers and were left in place: `warden.profile.theme*/language`, `shell.settings.title`, `parent.nav.settings`, `warden.notifications.*`.
- The illustrations in dark mode, the scrim strength (light `bg-scrim` is 24%, the old TimePickerSheet veil was 40%) and the student-edit switch thumb (now `bg-background`) have not been seen on a device.
- Still open: the platform fixes (androidStatusBar, expo-system-ui background, predictiveBackGestureEnabled). The login gradient CTA is already gone; the reference-screens step replaced it with a solid primary button.

### 2026-12-07 — Phase 1 — Reference screens: Login, Student Home, Gate pass, Warden Brief, Admin Approvals (uncommitted, branch v2)

`tsc --noEmit` is 0 errors, `check-theme-tokens` passes, and `expo export` bundles both iOS and Android. Every `t("…")` key in the changed files exists in en and hi. Nothing was run on a device; the checklist is `docs/DESIGN-REVIEW.md`.

- **New design pieces** (`@/design`): `Banner` (tone + icon; danger and warning are alerts), `TextInputField` (HeroUI TextField with leading/trailing, bottom-sheet aware), `DateTimeField` (@expo/ui community DateTimePicker: compact on iOS, date and time dialogs on Android, steppers when `ExpoUI` is missing, gated by `hasExpoUI` in `native-ui.ts`), `Timeline` (done/current/upcoming/failed with icons), `Reveal` / `enterFromBelow` / `fadeIn` / `layoutTransition` (Reanimated, `ReduceMotion.System`). `src/lib/format.ts` has the locale-aware date, time and money formatters (`useFormatters`). `qrColors` in tokens.ts keeps the QR black on white in dark mode.
- **Login / OTP / biometric lock**: restyled on tokens and design primitives with the same auth logic. Native Phone | Email segmented control, solid primary button (the old gradient/navy CTA and the raw hex in `AuthChrome.tsx` are gone), forgot password as a text button, error and notice banners, biometric hint row when the device supports it, apply link kept. OTP and `BiometricLock` use haptics on success and failure.
- **Student Home**: greeting, room card (opens the allocation sheet), dues card (total in paise via `fmt.money`, overdue pill, Pay opens Fees), today's mess with "up next", gate-pass status card, recent notices, up to 4 quick actions. Every card is gated by its permission. The data comes from the same queries as before.
- **Gate pass**: the request sheet has native pickers, quick 2/4/8h chips and a Zod schema (`src/schemas/gate-pass.ts`). The insert is unchanged (`expected_in_at`, PENDING_WARDEN); it moved to `src/features/gate-pass/queries.ts` with the same query keys. Headline pass card with a large QR, a pass detail sheet with a status timeline, and history rows. `useMyPasses` now also selects `warden_approved_at, actual_out_at, actual_in_at, decision_reason` for the timeline. `?new=1` opens the request sheet once.
- **Warden Brief**: six StatTile KPIs (present, absent, out on pass, overdue returns, open complaints, pending approvals; an unmarked student counts as present, as on the web), the overdue list from ACTIVE passes past `expected_in_at`, today's visitors, permission-gated quick links, the KYC queue and recent activity.
- **Admin Approvals**: native KYC | Refunds | Leave segments with counts, the segment kept in the URL (`?segment=`), and an Approvals tab badge with the total. Shared lists in `src/features/approvals/` (`queries.ts`, `lists.tsx`, `DecisionSheet.tsx`). The warden KYC card now uses the same list.
- **i18n:** new `login`, `picker`, `timeline`, `gatePass`, `studentHome`, `brief`, `approvals` namespaces in en + hi (count keys use `_one` / `_other`).

**Decisions:**
- KYC: swipe right approves at once (no money moves); reject always opens the sheet and needs a reason (3–500). Same `fn_decide_kyc_document` call and `["kyc-pending-queue"]` key as Phase 0. Admin scopes by `documents.property_id`; the warden queue stays RLS-scoped.
- Refunds: `fn_approve_refund` exists live (checked read-only). Every decision goes through a confirm sheet with a money warning and a required reason. The live function does not require a reason yet (B21), so the app enforces it. Approve is disabled on your own refund (the server blocks it too). The cache is invalidated after the server answers, with no optimistic update.
- Leave: read-only. `review_leave_request` exists live, but the app has no leave-review mutation yet, so the sheet's buttons are disabled and it links to the web.
- "Biometric entry" on login is a hint row plus the restyled lock screen. A biometric sign-in without a stored session is not possible.

**Known issues:**
- Not seen on a device: iOS 26 glass on the sheets, the @expo/ui pickers (they need a dev build; Expo Go shows the stepper fallback), Android picker dialogs, Hindi at large text sizes, swipe actions with TalkBack.
- Warden activity details still come in English from `warden-activity.ts`; only the activity titles are translated.
- The gate-pass skeletons in `StudentSkeletons` have no callers now. The access-pending and web-handoff screens still use the HeroUI Button and Typography.
- The refund reason is required only by the app until B21 is live.
- Still open from earlier steps: platform fixes (androidStatusBar, expo-system-ui, predictiveBackGestureEnabled), the hex sweep outside the touched files, and `auth.signupConfirmEmail` missing in hi.json.

### 2026-12-07 — Phase 1 — Shared chrome: Profile & Settings sheet, notifications inbox, workspace switch (uncommitted, branch v2)

`tsc --noEmit` is 0 errors, `check-theme-tokens` passes, `expo export` bundles iOS (5055 modules) and Android (5104 modules), and the route scan finds 58 URLs with no duplicates. Nothing was run on a device.

- **Profile & Settings sheet** (`src/features/shell/ProfileSettingsSheet.tsx`): one role-aware component, presented as a native `formSheet` route `/<role>/settings` on every role's outer Stack (`useProfileSheetOptions()` in header.tsx: grabber, iOS detents [0.75, 1], Android [1], transparent content on iOS 26 so the sheet is Liquid Glass). Every header avatar opens it (`studentStack.settings`, `wardenStack.settings`, `parentStack.settings`, `adminStack.settings`, `accountantStack.settings`).
  - Identity card (avatar, name, role, hostel); Student and Warden tap through to their Profile screen.
  - Role items (§4), each permission-gated, only where a screen exists: Student Notices (`notices_view`); Warden/Admin Notices (`notices`), Mess (`mess_menus`), Reports (`reports_view`), Activity via `useStaffNavigator`; Admin Property row → `switch-property` sheet; Parent child switcher (>1 child) + Complaints (`can_view_complaints` of the selected child). Missing screens are omitted (listed in the file header).
  - Every role: WorkspaceSwitcher (only >1 workspace), Language + Theme segmented controls, biometric toggle, Change password, Continue on web (Admin/Accountant), Terms, Privacy, Delete account (existing Alert flow, now `useAccountDeletionPrompt()` in LegalLinks), Sign out (confirm → `useSignOut`), app version.
  - Rows that navigate do `router.back()` then the push; expo-router's routing queue resolves the push after the pop.
  - `AccountSettingsScreen` (interim) is deleted. Student Profile lost its language switch, workspace switcher, biometric, legal links, sign out and version; Warden Profile lost the "Account & security" card (theme, language, biometric, change password), switcher, legal links and sign out. Their identity/contact content is unchanged.
- **Change password** moved from `/warden/change-password` to the shared root route `/change-password` (`sharedRoutes.changePassword`), same flow (re-verify current password when the account has an email), restyled on design primitives.
- **Notifications** (`src/lib/notifications.ts`, `src/features/notifications/`):
  - Query key is now `[tenantId, "notifications", "inbox", userId]` (`notificationKeys`, `isNotificationsKey`), and the inbox is filtered to the active workspace's tenant. Realtime (`notif-<user>-<instance>` on `recipient_user_id`) invalidates every notifications key; bells read the same cache. The admin property switch keeps notifications queries.
  - Inbox (`app/notifications.tsx`): iOS large title, design rows (tone icon well + unread dot + type label + relative time), swipe or screen-reader action "Mark read", "Mark all read" in the header, pull to refresh, skeleton, error and empty states. Optimistic removal then server dismissal, same as the web bell.
  - Tapping a row dismisses it and opens `notificationTarget(row, {role, can})` (`routing.ts`, mapping table in the file header, built from the event types/payload keys in the live DB). The target is checked against the same permission that decides whether the tab exists (NativeTabs cannot focus a missing tab). No target → detail `Sheet`. Navigation is `router.back()` + `router.navigate(href)`.
  - Titles: payload `title`/`body` as sent; type labels translated (`inbox.types.*`, 25 event types).
- **Workspace switch** (`useWorkspace().switchWorkspace`): `prepareWorkspace(key)` persists the pick and re-resolves permissions without publishing; then `queryClient.clear()`, `commit()` and `navigationRef.resetRoot({ routes: [{ name: <role segment> }] })` in the same tick, so the old portal (and any sheet/inbox above it) is replaced by a fresh shell at its first tab, also for a same-role switch. Non-shell roles (Super Admin) fall back to `router.replace`. `activateWorkspace` still exists (prepare + commit).
- **Design:** new `IconWell` primitive. `WorkspaceSwitcher` and `BiometricUnlockSetting` restyled as grouped rows (biometric takes an optional `separator`).
- **i18n:** new `account.*` and `inbox.*` namespaces in en + hi.

**Decisions:**
- The sheet is a route per role (inside the role providers), not one root route: it needs the shell snapshot, the admin property context and the parent's child context.
- Workspace switch resets the root navigator instead of `router.replace`: a NativeTabs re-key restores the old route state, and a replace from a sheet in the same role would add a second `(tabs)`.
- The inbox is scoped to the active tenant; a user with two hostels sees each hostel's alerts in that workspace.
- Opening a notification with no mobile screen still dismisses it (it was read in the detail sheet), as mobile did before.

**Known issues:**
- Not seen on a device: the form sheet on iOS 26 (glass with solid cards), the [0.75, 1] detents with a scroll view, Android full-height formSheet, the back-then-push transition from a sheet, `resetRoot` on a workspace switch.
- Complaint targets pass `complaintId` but no complaint screen reads it yet (Phase 2-4). Notice notifications carry no notice id, so they open the notices list.
- `src/components/student/SignOutDialog.tsx` has no callers now; `warden.profile.theme*`, `shell.settings.title`, `parent.nav.settings` and `warden.notifications.*` keys are unused. `auth.signupConfirmEmail` is missing in hi.json (pre-existing, unused).
- Still open from earlier steps: login gradient CTA, platform fixes (androidStatusBar, expo-system-ui, predictiveBackGestureEnabled), hex sweep.

### 2026-12-07 — Phase 1 — NativeTabs shells: Parent, Hostel Admin and Accountant (uncommitted, branch v2)

All five role groups now run on NativeTabs with one native Stack per tab, using the Student/Warden pattern (`RoleShellGate` → outer Stack → `(tabs)` keyed by the workspace, `useNativeTabsStyle`, `tabIcon`, `useNotificationsRealtime` once per tabs layout). `tsc --noEmit` is 0 errors, `check-theme-tokens` passes, `expo export` bundles iOS and Android, and the route scan finds 55 URLs with no duplicates. Nothing was run on a device.

- **Routes:** Parent `/parent/{home,gate-pass,attendance,fees,chat}`, `/parent/home/complaints`, `/parent/settings`. Admin `/admin/{dashboard,approvals,operations,students,finance}`, `/admin/operations/{complaints,notices,reports,activity}`, `/admin/students/{student-detail,student-edit}`, `/admin/settings`, `/admin/switch-property` (formSheet). Accountant `/accountant/{dashboard,students,payments,invoices,refunds}`, `/accountant/settings`. `app/(admin)`, `app/(accountant)` and `RolePlaceholderScreen` are deleted. `src/lib/routes.ts`: `parentTab`/`parentStack`, `adminTab`/`adminStack`, `accountantTab`/`accountantStack` (`parentRoutes` and `staffHome` are gone). `destinationForRole` maps to the first tab of each role.
- **Parent:** the screens were moved, not rewritten (`index`→`home/index`, `complaints`→`home/complaints`, `payments`→`fees/index`, `messages`→`chat/index`). `ParentContextProvider` (child switcher) now sits inside `RoleShellGate`. All five tabs always render, because link flags belong to the selected child, which can change without a workspace switch, so hiding tabs would remount NativeTabs. Each screen keeps its own "not shared" state. Changes made:
  - Scroll roots got `contentInsetAdjustmentBehavior="automatic"` + `useScreenBottomPadding("tabs")`.
  - The light-only `colors` became `useThemeColors()`, and the hex in Home/Complaints/Chat became tokens. The status-chip hex maps remain for the sweep.
  - Home has a Complaints quick action, shown when `can_view_complaints`.
  - Chat keeps the working thread. It fixed a hooks-after-return bug, and the no-conversation, not-linked and error states use design `EmptyState`. Opening a new chat still needs B8.
  - The header avatar opens `/parent/settings`, which carries Sign out (it used to be in the JS tab header).
- **Staff modules are role-agnostic** (`src/features/staff/`):
  - **`staff-scope.tsx`:**
    - `StaffScopeProvider` `{kind:"admin", propertyId, permissions}`. `useMyStaffProperty`/`useWardenPermissions` answer from it when present, so warden behaviour is unchanged without it. `useMyStaffProperty`'s key gained a trailing `"warden"`/`"admin"` element.
    - `OperationsHubProvider`.
  - **`staff-navigator.ts`:** `useStaffNavigator()` maps the module intents per shell. Brief KPIs and quick links, the student list → detail → edit, and edit's fallback now go through it instead of hard-coded `wardenTab`/`wardenStack`. The gate route also exports `GateModule({ initialTab })`.
- **Admin:**
  - **`AdminPropertyProvider`** (`src/features/shell/admin-property.tsx`):
    - Lists `properties` of the workspace tenant under RLS (the web switcher query).
    - Persists the pick per user+tenant in SecureStore and reconciles a stale id like the web (stored → workspace property → first).
    - Resolves before the tabs mount, then provides the admin `StaffScope`.
    - On a switch, once every mounted screen has re-keyed, it removes all queries left without observers, except `admin-properties`, `profile-summary` and `my-notifications`.
  - **Header:** avatar → `/admin/settings`; `AdminPropertyPill` + bell on the right. The pill has no fill on iOS 26 (the system glass capsule) and is a tonal pill elsewhere. It is disabled with ≤1 property and opens the `switch-property` formSheet (native sheet, glass on iOS 26).
  - **Dashboard:** replaces the Phase 0 placeholder. It shows a property card plus 4 `StatTile`s (residents, open complaints, gate passes waiting, visitors today) built from the Brief's existing queries (same keys), each opening its screen.
  - **Approvals:** mounts the existing `KycApprovalQueueCard` plus a placeholder for refunds and leave.
  - **Finance:** placeholder with "Continue on web".
  - **Operations hub:** a `SegmentedControl` for Brief · Gate · Attendance · Mess · Visitors. It mounts the warden modules. Visitors is `GateModule initialTab="visitors"` until a dedicated log exists. The segment is URL state (`?segment=` + the gate's `?tab=`). Visited segments stay mounted and hidden (display none + a11y hidden), so switching never drops an unsaved attendance roster. Complaints/Notices/Reports/Activity push in the Operations stack; Students reuse the warden list, detail and edit via route re-exports.
- **Accountant:** read-only placeholders for all 5 tabs (dashboard shows the workspace). Payments/Invoices/Refunds render only with `payments_view`/`invoices_view`/`refunds`, fixed at mount from the workspace snapshot.
- **Shared:**
  - `AccountSettingsScreen` is the interim Profile & Settings for Parent/Admin/Accountant: account card, workspace switcher, theme + language segmented controls, biometric, Continue on web (staff), legal, Sign out with confirm.
  - `ComingSoonScreen` is the polished placeholder.
  - `ShellLoading`/`ShellError` are exported from `RoleShellGate`.
  - Header presets `useParentTabRootOptions`, `useAdminTabRootOptions`, `useAccountantTabRootOptions`.
- **i18n:** `shell.{continueOnWeb,settings.*,property.*,admin.*,ops.*,accountant.*}`, `parent.nav.{fees,chat}` and `parent.home.complaintsAction(Sub)`, in en + hi.

**Decisions:**
- Admin screens reuse the warden route modules by re-export (`export { default } from "../../../warden/(tabs)/..."`) instead of moving 5k lines in a shell step. Phase 3/4 should move them into `src/features/staff/` and point both roles at it.
- The property switcher is a native formSheet route, not a JS bottom sheet in the header. Header components can be re-created on option changes, and a route gets system glass and predictive back for free.
- Admin tabs are not remounted on a property switch. Screens re-key their queries instead, and the stack state survives (the web also keeps the page on switch).
- Approvals' `webPath` is `/admin/finance` (web refunds live there); Finance hands off to `/admin/finance`; no-property hands off to `/admin/properties`.

**Known issues:**
- Not seen on a device: the pill inside the iOS 26 bar-button capsule (and its width with long Hindi titles on the Android top app bar), the formSheet detents on Android, native segmented controls with 5 segments (Hindi labels may truncate), and the hidden-but-mounted hub segments with iOS scroll-edge/minimise behaviour.
- Cross-tab opens with params (Dashboard → Operations `?segment=gate`) reuse the hub root only when it is on top (same caveat as warden Brief → Students).
- Frozen (unfocused) tabs keep observing the previous property's keys until focused, so those queries are dropped on the next switch instead of immediately.
- Hidden hub segments keep their realtime channels open (gate passes, complaints).
- Warden modules mounted for the admin still write `approver_type: "WARDEN"` in the direct gate-decision fallback (pre-existing; B2 `fn_decide_gate_pass` decides server-side when deployed).
- Parent status-chip hex maps and `src/components/EmptyState` (deprecated shim) remain in the parent screens for the hex sweep.

### 2026-12-07 — Phase 1 — NativeTabs shells: Student and Warden (uncommitted, branch v2)

Student and Warden now run on `expo-router/unstable-native-tabs` with one native Stack per tab. `tsc --noEmit` is 0 errors, `check-theme-tokens` passes and `expo export` bundles iOS and Android. Nothing was run on a device.

- **Routes (no collisions):** role portals are real segments. Student: `/student/{home,fees,gate-pass,mess,complaints}` (tabs in `app/student/(tabs)/<tab>/`), `/student/home/notices`, `/student/home/notice-detail`, `/student/profile`, `/student/profile-edit`. Warden: `/warden/{brief,students,attendance,complaints,gate}`, Brief stack `/warden/brief/{mess,notices,reports,activity}`, Students stack `/warden/students/{student-detail,student-edit}`, outer `/warden/{profile,profile-edit,change-password}`. Shared `/notifications` (was warden-only). `(parent)` → `app/parent/` (`/parent`, files unchanged apart from the move). `(warden)/index` deleted. Every URL is now unique (checked by stripping groups). All hrefs live in `src/lib/routes.ts`; `destinationForRole` uses them.
- **Shell (`src/features/shell/`):** `RoleShellGate` mounts a role only when the workspace is `ready` (loading / Retry+Sign out / redirect to the right role or access-pending). `useShellSnapshot` keeps role + permissions fixed until the workspace KEY changes, so triggers never change after mount; NativeTabs is keyed by the workspace. Student tabs Fees / Gate Pass / Mess / Complaints render only when `finance_view` / `gate_passes_view` / `mess_view` / `complaints_view` is on; Home tiles stop linking to a hidden tab.
- **Tab bar:** `useNativeTabsStyle()` — iOS sets only tint + badge colour + `minimizeBehavior="onScrollDown"` (glass keeps its vibrancy); Android sets the M3 bar, indicator, ripple, icon/label colours from `useNavColors()`, labels always shown. Icons via `tabIcon()` (SF Symbol pair + Material Symbol). Badges: warden Complaints (open) and Gate (PENDING_WARDEN), student Fees (invoices due) and Complaints (WAITING_FOR_STUDENT), from the queries Brief/Home already run (same keys).
- **Headers:** `useLargeTitleScreenOptions` (iOS large title, transparent; iOS 26 uses the system scroll-edge glass, older iOS `systemChromeMaterial`; Android opaque M3 top bar) for scroll-root tab roots (all student tabs, warden Brief). `useInlineScreenOptions` (opaque) for pushed screens and the warden tabs with fixed toolbars above a list (Students, Attendance, Complaints, Gate). Tab roots get avatar top-left (`StudentHeaderAvatar` / `StaffHeaderAvatar` → the role Profile screen) and `HeaderBellButton` (unread badge → `/notifications`).
- **Notifications:** `useMyNotifications` split into the query + `useNotificationsRealtime()`; the tab layouts mount realtime once, bells read `useUnreadNotificationCount()` from the cache.
- **Screens moved, behaviour kept:** in-screen headers/back rows replaced by native headers (subtitles kept as a muted line; student Profile keeps its EN/हिंदी switch in content; student-detail sets its title via `<Stack.Screen>`; the inbox puts "Mark all read" in `headerRight`). Scroll roots set `contentInsetAdjustmentBehavior="automatic"` (now the `KeyboardAwareScroll` default) and use `useScreenBottomPadding()` instead of the old fixed tab-bar insets. The AgreementGate got a top safe area.
- **Removed:** `StudentTabBar`, `WardenTabBar`, `StudentScreenHeader`, `StudentProfileButton`, `WardenHomeHeader`, `WardenProfileButton`, `WardenBackHeader`, `use-student-tab-bar-inset`, `use-warden-tab-bar-inset`, and the layout `insets.top` padding. M11 (warden avatar top-right, raised centre tab) is superseded by V2-PLAN §4.
- **i18n:** new `shell.*` keys (openProfile, notifications, notificationsUnread, dailyBrief) in en + hi.

**Decisions:**
- Real path segments over uniquely named tab folders: readable deep links (`/student/fees`) and a clean slot for the other roles.
- Fixed-toolbar warden tabs use an opaque inline header instead of a transparent large title: their toolbar is not inside a scroll view, so it would sit under a transparent bar and the title could never collapse.
- The avatar opens the existing Profile screen as the placeholder for the Profile & Settings sheet. The next step should make the sheet a route and point `useStudentTabRootOptions` / `useWardenTabRootOptions` at it.
- Typed routes regenerated (`.expo/types/router.d.ts`, gitignored) with `@expo/router-server` `regenerateDeclarations`, same as `expo start`, so the hrefs are type-checked without casts.

**Known issues:**
- Not seen on a device: glass tab bar, minimise-on-scroll, large-title collapse inside `KeyboardAwareScroll` (KeyboardAvoidingView → ScrollView), header avatar/bell inside the iOS 26 glass bar-button capsule, Android Material Symbol tab icons.
- A deep link (or stored nav state after a workspace switch) to a student tab whose module is off throws in dev (NativeTabs cannot focus a hidden tab) and falls back to the first tab in release. Guard deep links in Phase 6.
- Cross-tab pushes with params (Brief → Students `?attendance=`) reuse the Students root only when it is on top; if a student detail is open there, a second root is pushed.
- Badge hooks open their own realtime channels (complaints, gate passes) in addition to Brief's.
- Parent, Admin and Accountant still use the old shells (parent keeps JS Tabs + the deprecated light-only `colors`).

### 2026-12-07 — Phase 1 — Design primitives (uncommitted, branch v2)

Built the `src/design/` primitive set, exported from `src/design/index.ts` (`import { … } from "@/design"`). `tsc --noEmit` is 0 errors, `check-theme-tokens` passes, and `expo export` bundles iOS and Android with the whole barrel imported. Nothing was run on a device.

- **Material:** `GlassSurface` uses Liquid Glass `GlassView` on iOS 26 (`hasLiquidGlass`), a system-material `BlurView` on older iOS, and BlurView + `bg-glass-wash` + a hairline on Android/web. Reduce Transparency gives an opaque surface. It is for headers, toolbars, FABs, sheets and toasts only, never content.
- **Layout:** `Screen` (`contentInsetAdjustmentBehavior="automatic"`, pull to refresh, `bottomInset` tabs/safe/none), `useScreenListProps()` for FlashList, `ScreenView`.
- **Surfaces and data:** `Card` (solid, pressable with HeroUI PressableFeedback highlight/ripple), `StatTile` (web KpiCard), `TonePill`, `StatusBadge` (labels from `design.status.*`), `EmptyState`, `SectionHeader`, `Avatar`/`StorageAvatar` (expo-image, `cacheKey` = storage path, initials fallback), `ListRow` + `ListSeparator` (ReanimatedSwipeable actions, mirrored as screen-reader custom actions).
- **Controls:** `Button`/`IconButton` (HeroUI, 44pt minimums, loading, haptic), `SegmentedControl` (SwiftUI Picker on iOS, M3 segmented buttons on Android via @expo/ui, JS fallback on web or when the `ExpoUI` native module is missing), `Sheet` (HeroUI BottomSheet = gorhom; glass background on iOS 26), `Skeleton` presets (shimmer, static with Reduce Motion).
- **Feedback:** `useNotify()` + `GlassToast` (tone icon, haptic on success/warning/error), `haptics` (selection/impact/success/warning/error, no-op on web).
- **Icons:** `AppIcon` (SF Symbol / Material Symbol / Lucide) and `tabIcon(name)` → `{ sf: {default, selected}, md }` for `NativeTabs.Trigger.Icon`, for every tab in V2-PLAN §4.
- **Tokens:** added `glassWash`, `glassBorder`, `scrim` (both themes). `cx()` = tailwind-merge taught the custom `text-*` / `rounded-*` scales. `normaliseStatus` exported.
- **Refactors (no behaviour loss):** `useAppToast` and `LiquidGlassToast` delegate to the design toast (no haptics on the legacy path). `components/EmptyState` re-exports the design one. `WardenKpiCard`/`WardenStatusChip` adapt to `StatTile`/`TonePill` (chips now carry an icon). `StudentProfileButton` uses `StorageAvatar` (36 → 40pt avatar). `BlurredOverlays` uses the scrim token and a translated close label. Deleted the unused `LiquidGlassSurface`.

**Decisions:**
- One sheet approach: HeroUI BottomSheet (already used by existing sheets), not the @expo/ui sheet.
- HeroUI button heights are fixed on the 14px rem (sm 35, md 42), so `Button` sets `h-auto` + min heights (36 + hit slop / 48 / 54).

**Known issues:**
- The @expo/ui segmented control and expo-glass-effect need a fresh dev build. Until then the segmented control falls back to JS.
- Not yet verified on device: Android Compose segmented colours with 8-digit hex, and the glass sheet background radius.
- Rem is 14px, so `min-h-11`-style classes elsewhere are 38.5px, not 44. Primitives use explicit dp.

### 2026-12-07 — Phase 1 — Theme tokens (uncommitted, branch v2)

Ported the web `styles.css` palette (light and dark) into a complete, checked token system. `tsc --noEmit` is 0 errors and `node scripts/check-theme-tokens.mjs` passes. Nothing was run on a device.

- **`src/theme/tokens.ts`** is the typed source for JS values. It holds a 77-key `palette.light/dark`, the HeroUI raw-variable bridge, `navColors` (NativeTabs tint, inactive, M3 bar, indicator, ripple, badge, header, `statusBarStyle`), `brandGradient`, `chartSeries()`, `radius`, `MIN_TOUCH_TARGET` and the deprecated `legacySoftFills`. It has no imports, so the checker can load it with Node type stripping.
- **`global.css`** is regenerated from the same values: every `--color-*` in both `@variant` blocks, the HeroUI raw vars, `rounded-card`/`rounded-sheet`, and the iOS type scale as `--text-*` (size, line height and weight).
  - I checked the output with Uniwind's own native compiler. `text-large-title` emits fontSize, lineHeight and fontWeight as numbers, `bg-tone-success-bg` resolves to 8-digit hex, and `bg-subtle` and `rounded-card` are generated.
- **`scripts/check-theme-tokens.mjs`** (`npm run check:tokens`) fails on any drift between the CSS, the tokens and the typography values. It also catches a variable that exists in only one variant.
- **`src/theme/status.ts`** defines the six tones: success, warning, danger, info, neutral and brand.
  - Each tone has palette keys, literal Uniwind classes (`text-tone-x`, `bg-tone-x-bg`, `border-tone-x-border`, solid and onSolid), a Lucide icon and an SF Symbol.
  - `toneForStatus()` and `statusVisual()` map domain statuses to tones: paid, overdue, occupied, vacant, open, resolved, pending, present and others.
- **`src/theme/typography.ts` and `src/design/Text.tsx`** set the iOS type scale (largeTitle to caption2) in the system font.
  - Titles get the `header` accessibility role.
  - Only large titles have a font-scale cap.
- **Theme override:** `applyThemePreference` now calls `Appearance.setColorScheme` and `Uniwind.setTheme`. For "system" it clears the native override first, so Uniwind reads the real OS scheme.
- **Theme hooks:** `use-theme-colors.ts` adds `useColorSchemeName`, `useNavColors`, `useToneColors`, `useBrandGradient` and `useCSSColor` (live `useCSSVariable` with a token fallback).
- **Root layout:** the status bar uses `navColors`.
- **Fraunces:** the brand mark is an image, so Fraunces is no longer used for anything.
  - It was removed from the 11 title usages.
  - The root no longer blocks on `useFonts`.
  - `src/theme/fonts.ts` stays, marked unused.

**Decisions:**
- **Dark primary is now the web's TEAL `#2cc9c0`** (ring `#5eead4`), replacing gold. The mobile values now follow the web: light muted text `#4a5a64`, border `#d2dbde`, input `#bfcbcf`, soft fill `#e7ecec`.
- Web `bg-muted` maps to `bg-default` and web `bg-accent` maps to `bg-subtle`, because HeroUI owns the `muted` and `accent` names.
- Light tone text for success, warning and danger is one shade darker than the solid. This lifts it to WCAG AA (5.2 to 6.2:1); the web pairing measures 3.9 to 4.4:1.
- Legacy `colors.ts` keys stay, so no screen breaks: `muted` is the fill and the `*Soft` keys keep their values.

**Known issues:**
- 277 hex literals remain outside `src/theme`, for the sweep step.
- The deprecated `colors` export always returns the light palette. Parent screens still use it.
- `@expo-google-fonts/fraunces` is still a dependency.
- No screen hard-codes the old gold hex; only a comment in `WardenActivityIcon` mentions it.

### 2026-12-07 — Phase 0 review fixes (uncommitted, branch v2)

Applied the Phase 0 review findings. `tsc --noEmit` is 0 errors. Nothing was run on a device.

- **Accountant permissions:** `buildPermissions` now ports web `useAccountantPermissions` exactly: an explicit bag value wins, otherwise only the finance keys default to true. It then keeps only `*_view`, `refunds` and `gate_any`, because the mobile portal is read-only (V1). The `refunds_view` and `deposits_view` keys are gone.
- **Workspace scoping (V15):** `useMyStaffProperty` and `useWardenPermissions` follow the active workspace's tenant and property, filtered on role WARDEN. The parent layout starts from `workspace.studentId` and resets its child pick when the workspace changes.
- **Pipeline:** every `listWorkspaces` read throws on error, so the user gets Retry instead of a wrong destination. A run publishes only while it is the newest run, the store is still `resolving` and the session user has not changed. `ensureWorkspace` runs only on `idle`, which closes the sign-out race.
- **Agreement (#8):** `AgreementGate` calls B4 `accept-agreement` (`acceptAgreement` in `db.pending.ts`). Until B4 is deployed it uses the direct path, which now sets `signed_by_user_id` and shows advance failures (re-entrant on retry).
- **Other fixes:**
  - The status bar follows the Uniwind theme.
  - Brief visitor dates use the property's day.
  - Brief Mess, Notices and Reports links are permission-gated, and the warden Mess screen is guarded like Reports.
  - Attendance waits for the out-pass query and locks rows if it fails. `bulkMarkAttendance` no longer sends the id list in the URL.
  - Non-null assertions are removed.
  - Parent gate-pass status labels are translated.
  - Parent Settings (`/(parent)/settings`) hosts WorkspaceSwitcher and biometric unlock.
  - Admin and Accountant entries are renamed to `/admin-home` and `/accountant-home`.
  - Expo SDK 57 packages are bumped to the `expo install --check` versions (bun).
  - `RAZORPAY_WEBHOOK_SECRET` is removed from the local mobile `.env`.

**Deferred:**
- **#8, first invoice (deferred on B4):** until `accept-agreement` is deployed, a student who signs on mobile gets a signed agreement and an advanced allocation, but no first deposit/rent invoice. The invoice needs the service role.
- **iOS submit:** the non-numeric `ascAppId` placeholder was removed from `eas.json` on 2026-12-08 (Phase 7 QA fixes), so `eas submit -p ios` falls back to the interactive Apple login. Still open: create the App Store Connect record and set `submit.production.ios.ascAppId` to its numeric Apple ID (V2-PLAN §7 Phase 7).
- **Route collisions:** `/profile` (student and warden) and `/` (index, `(warden)/index`, `(parent)/index`) still collide. Rename them before push deep links are added in Phase 6.

---

### 2026-12-07 — v2 review + plan (no code changed)

Full web↔mobile gap review plus product interview. The output is `docs/V2-PLAN.md` (status: draft for approval). It supersedes M1, M8 and M9.

**Decisions:**
- Roles: Student, Warden, Admin (tiers A+B, plus the warden toolset) and Parent (alive, with new features) get portals; Accountant is read-only; Super Admin is handed off to web.
- Login: phone OTP or email; no sign-up in the app.
- Push notifications are in v2.
- Payments use the native Razorpay SDK.
- Sentry for crash reporting.
- Look: Liquid Glass on iOS 26; Android uses the Material 3 tab bar with frosted surfaces.
- Release: v2 ships on Android and iOS together, and the Play launch of the current build is on hold.

**Known runtime breakages** (the untyped client hides them from tsc): see the V2-PLAN §1 table.

**Security issues found in the shared DB:**
- S1: cross-tenant refund lock.
- S2: notices leak across audiences.
- S3: accountants read student rows tenant-wide.

**Next step:** owner approves the plan, then Phase 0 (mobile) and Phase B (web backend branch) start in parallel.

---

### 2026-08-27 — Complaints toast + fees pay/receipt

- Collapsed “New Complaint” row now uses Pressable + Typography (ghost Button labels were blank in dark mode).
- Success toast via HeroUI `useToast` after complaint submit.
- Fees: Razorpay WebView checkout (`createStudentRazorpayOrder` → Edge `razorpay-create-order`), paid invoices get Download receipt (signed storage URL or shared text fallback). Env: `EXPO_PUBLIC_RAZORPAY_KEY_ID` (public test key only).

---

### 2026-08-27 — Dark-mode text contrast (HeroUI muted clash)

HeroUI `Typography color="muted"` / Label / Description read `--color-muted` as **text**. Hostylia had stored a dark surface fill there (`#0f1730`), so secondary copy vanished on navy cards. Fixed: `--color-muted` is now readable secondary text (`#b8c0cc` dark / `#51606b` light); soft fills use `--default` / `bg-default` (migrated former `bg-muted`).

---

### 2026-08-27 — HeroUI accent + student screens + tab bar

- Mapped HeroUI `--accent` to Hostylia brand primary (teal light / gold dark) in `global.css` so edit-profile Buttons are no longer default blue.
- Migrated student profile, home, fees, gate-pass, mess, complaints (+ shared header) to HeroUI Native (`Card`, `Button`, `Chip`, `TextField`, `Alert`, `Typography`, `Spinner`).
- Removed the focused-tab highlight dot from `StudentTabBar`.

---

### 2026-08-26 — Student profile-edit: keyboard, calendar DOB, year select

Rewrote `app/(student)/profile-edit.tsx` on HeroUI Native (`TextField`, `Select`, `RadioGroup`, `Dialog`, `Button`, `Card`). HeroUI Native has no Calendar — `DateCalendar` is the web Calendar anatomy (header, prev/next, day grid) built from `Button` + `Typography`. DOB is a dialog calendar (YYYY-MM-DD, age 10–80). Academic year is a dialog `Select` of `YYYY-YY` values so it is never a text field under the keyboard. Focused text fields scroll above the keyboard (`KeyboardAvoidingView` + `useKeyboardFieldScroll` + extra scroll padding).

---

### 2026-08-26 — Student profile matches light-mode reference

Rebuilt `app/(student)/profile.tsx` to the Hostylia profile mock: identity card with completion ring + camera, Edit Profile, personal details grid, Stay Details, language segmented control, logout. Completion is filled/11 (name, phone, email, gender, DOB, admission, institute, course, year, allocation, photo). Photo uploads to public `avatars` bucket (`{userId}/…`) and writes `students.photo_path` + `profiles.avatar_path`. Added `expo-image` + `expo-image-picker`.

---

### 2026-08-26 — Phone OTP `7000000009` student data linked

**Cause of empty app:** Auth user `072fc9a3-1624-4d54-9be7-38b6014c051e` (`otp.917000000009@dev.hostylia.local`, hardcoded OTP stub) had no `students.profile_id` match. Seed student `e1f850cb-…` (`+917000000009`) was pointed at a different profile (`fde03480-…`, Accountant on another tenant).

**Supabase data applied:**
- Relinked student `e1f850cb-6ab3-4c47-bec5-b3a7aa3e76c7` → auth user `072fc9a3-…`; name set to `Dev Student`.
- ACTIVE `tenant_memberships` + STUDENT `role_assignments` on Durga / Rj Group.
- Added PAID July invoice `INV-SEED-082605-PAID` and SIGNED agreement so the gate does not block.

Already present for this student: Room 906 / Bed B5, ISSUED August invoice ₹8,500, APPROVED gate pass Jaipur, HIGH complaint, KYC Aadhaar, today’s mess menus, property notices.

**Verify:** Pull-to-refresh or restart the app on the phone logged in as `7000000009` / OTP `123456`.

---

### 2026-08-25 — Warden mobile redesign

**What changed:**
- **Shell:** `app/(warden)/_layout.tsx` headerless; custom `WardenTabBar` with raised Attendance; `WardenProfileButton` → Profile route.
- **Theme:** `global.css` light/dark `@variant`; `src/theme/preference.ts` + SecureStore; `ThemeBootstrap` in root; `useThemeColors` for native props; Profile Light/Dark/System selector. Hostylia teal primary kept (not marketing gold / reference yellow).
- **Primary tabs:** Brief (KPIs, mess row, KYC queue, attention items, shortcuts), Students, Attendance (filters + dirty save), Complaints (filters + permission-gated transitions), Gate (Approvals/Scan/Visitors/Activity).
- **Supporting:** profile, profile-edit, change-password, mess, notices, activity, reports, enhanced student-detail + KYC.
- **Shared:** `src/components/warden/*`, `useWardenPermissions` in `staff-scope.ts`, en/hi keys.

**QA:** `bun run typecheck` clean. Device visual pass (light/dark/system + raised tab overlap) still recommended on emulator.

**Next step:** Parent portal polish; device QA of Warden themes/safe areas.

### 2026-08-22 — Student portal fully wired to live Supabase data

**What changed:**

- **`src/lib/sha256.ts`** — Pure-JS SHA-256 + FNV-1a + `randomHex` for Hermes (no `crypto.subtle`). Used for gate-pass QR token hashing (matching the web's `crypto.subtle.digest`) and agreement document fingerprinting.
- **`src/lib/student-queries.ts`** — Centralised TanStack Query hooks for the Student portal: `useStudentSelf`, `useKycComplete`, `useStudentInvoices`, `useMyPasses`, `useMessMenusToday`, `useMyMessFeedback`, `useComplaintCategories`, `useMyComplaints`, `useComplaintComments`, `usePropertyNotices`, plus `formatInr` (paise→INR), `getGreeting`, `formatDate`, `formatDateTime`. Query keys intentionally mirror the web's keys so they share cache entries if both tabs happen to be open.
- **`src/components/QrCode.tsx`** — QR renderer using `toqr` (already in node_modules, pure-JS encoder) + `react-native-svg`. No new native deps needed. ECLevel.L for maximum data capacity at small sizes. Renders dark-module Rects over a white background.
- **`app/(student)/_layout.tsx`** — Agreement gate implemented. Queries latest agreement; if `status !== "SIGNED"` and an agreementId exists, renders a full-screen click-wrap UI instead of the Tabs navigator. On accept: direct `supabase.from("agreements").update({status:"SIGNED",...})` + `supabase.rpc("advance_allocation_after_signing")`. Matches the web's `AgreementViewer` (same `AGREEMENT_TEXT`, same FNV-1a hash).
- **`app/(student)/home.tsx`** — Rewrote from placeholders to live data: real greeting with first name, Room/Bed from allocation, outstanding fees sum (paise→INR), latest gate pass status, today's mess menu count, property notices feed. KYC banner shown when `useKycComplete` returns false.
- **`app/(student)/fees.tsx`** — Invoice list from `invoices` table. INR formatting from paise. Status badges with colour coding. Outstanding dues summary at top. Razorpay note: `react-native-razorpay` not installed — shows note to use web portal.
- **`app/(student)/gate-pass.tsx`** — Request form (reason, destination, out/in date+time; plain TextInput with YYYY-MM-DD / HH:MM hints). On submit: generates `randomHex(24)` token → `sha256Hex(token)` hash → inserts to `gate_passes` directly (RLS-authed student session, same fields as web server fn). Pass list shows `PassStatusBadge`. For APPROVED/ACTIVE passes: rotates hash via direct supabase update, renders `<QrCode value={JSON.stringify({id,t:token})} />` — same payload as web. KYC gate prevents form submission.
- **`app/(student)/mess.tsx`** — Today's PUBLISHED menus from `mess_menus + mess_menu_items`. Star rating (1–5, Lucide Star) + optional comment. Feedback insert to `mess_feedback`. Duplicate submissions prevented via `useMyMessFeedback`. KYC-gated.
- **`app/(student)/complaints.tsx`** — Category picker (pill chips from `complaint_categories`), title, description, priority selector. Direct insert to `complaints` table with block/room/bed from current allocation. Complaint list with collapsible comments thread (fetches `complaint_comments` + `profiles` join). KYC-gated.
- **`app/(student)/profile.tsx`** — Real name from `students.full_name`, Room/Bed from allocation, admission number. Sign-out clears QueryClient + navigates to `/login`.
- **i18n** `en.json` + `hi.json` — ~80 new keys added for all student screens (agreement gate, fees, gate pass, mess, complaints, profile).

**Decisions made:**
- `toqr` (already in `node_modules` as a transitive dep) used instead of installing `react-native-qrcode-svg` (network issue prevented install). Works well with react-native-svg's `Rect` elements.
- Gate-pass creation uses direct `supabase.from("gate_passes").insert(...)` instead of the web's TanStack Start server function. The student session's RLS policy must allow this insert. If it doesn't, the error surfaces immediately in the form.
- Gate-pass QR reissue uses direct `supabase.from("gate_passes").update({qr_token_hash})`. If RLS restricts student update on this column, QR will show an error and a retry button.
- Agreement acceptance skips IP/UA collection (mobile has no server context); stores `"mobile"` as ip_address and a UA string.
- `FlashList` not used in new screens (version 2.0.2 has incompatible prop types vs `estimatedItemSize`); plain `map()` used for invoice/complaint lists. Pre-existing warden screens have the same FlashList type error.

**Blockers / known issues:**
- Gate-pass QR reissue will fail if `gate_passes` RLS does not allow student update of `qr_token_hash`. Check/add policy: `USING (student_id = current_student_id()) WITH CHECK (true)` or similar.
- `react-native-razorpay` not installed (network down). Fees tab shows accurate invoice list but no in-app payment; note shown to use web portal.
- `app/(warden)/gate.tsx` has a pre-existing TypeScript error (readonly array cast, line 757) — not introduced by this session.
- `FlashList` `estimatedItemSize` prop missing in v2.0.2 types — affects pre-existing warden screens too.

**Next step:** Wire Parent portal (attendance, gate-pass approval, payments, complaints). Then Warden daily-brief real data.

### 2026-08-22 — Parent tab labels match web

English `en.json` was missing `parent.nav.*` (Hindi already had them), so the tab bar showed raw keys like `parent.nav.attendance`. Added the same labels as the web bottom nav: Home, Attendance, Gate Pass, Payments, Complaints. Latest web `BOTTOM_NAV.PARENT` no longer includes Messages — that screen is header-only on mobile.

---

### 2026-08-22 — Android emulator Metro / Expo CLI connection fix

**Root cause of "Cannot connect to Expo CLI" warning:**
Two stacked problems on Windows:

1. **LAN vs localhost** — Previous sessions started Metro without `--localhost`, so the manifest advertised
   the host LAN IP (`192.168.29.2`) as `hostUri`/`debuggerHost`. The Android emulator's `127.0.0.1`
   resolves to itself, not the host — emulator cannot reach the LAN IP for the DevTools WebSocket (port
   8097), producing the "Cannot connect to Expo CLI" warning.

2. **IPv4 / IPv6 loopback mismatch on Windows** — Even after switching to `--localhost`, Metro bound to
   `[::1]:8081` (IPv6 loopback) because Node.js on Windows resolves `localhost` → `::1` first. `adb
   reverse tcp:8081 tcp:8081` forwards the emulator's `127.0.0.1:8081` to the host's `127.0.0.1:8081`
   (IPv4 loopback), which had nothing listening — Metro was on `[::1]:8081`. Connection silently failed
   and `expo-updates` reported `UpdateFailedToLoad`.

**Fix applied (2026-08-22):**
```powershell
# 1. adb reverse — forward both Metro and Expo DevTools ports
adb reverse tcp:8081 tcp:8081
adb reverse tcp:8097 tcp:8097

# 2. Windows portproxy — bridge IPv4 loopback → IPv6 loopback (persistent until reboot)
netsh interface portproxy add v4tov6 listenaddress=127.0.0.1 listenport=8081 connectaddress=::1 connectport=8081
netsh interface portproxy add v4tov6 listenaddress=127.0.0.1 listenport=8097 connectaddress=::1 connectport=8097

# 3. Start Metro with --localhost so manifest advertises 127.0.0.1 (not LAN IP)
#    EXPO_DEVTOOLS_LISTEN_ADDRESS=0.0.0.0 makes DevTools bind to all interfaces as belt-and-suspenders
$env:EXPO_DEVTOOLS_LISTEN_ADDRESS = "0.0.0.0"
bunx expo start --localhost --android

# 4. Launch Expo Go on emulator pointing at the localhost URL
adb shell am force-stop host.exp.exponent
adb shell am start -a android.intent.action.VIEW -d "exp://127.0.0.1:8081" host.exp.exponent
```

**Verified:** Manifest now shows `hostUri: "127.0.0.1:8081"`, `debuggerHost: "127.0.0.1:8081"`.
Metro bundled 3883 modules. `ReactNativeJS:W` logcat has zero "Cannot connect to Expo CLI" entries after
the fix.

**Note:** The `netsh portproxy` rules survive the current session but are removed on reboot. Re-run
them before each dev session on this Windows machine, or add them to a dev startup script. The `adb
reverse` rules also need to be re-applied after each emulator restart.

**Environment:** `.env` keys confirmed present — `EXPO_PUBLIC_SUPABASE_URL` ✅,
`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` ✅ (copied from sibling web project's `VITE_SUPABASE_*` vars).

### 2026-08-22 — Brand logo wired into mobile UI

**What changed:**
- Copied `hostylia-logo.png` (dark, 1491×584) and `hostylia-logo-light.png` (light, 1536×1024) from web `src/assets/` into `assets/brand/`.
- Created `src/components/BrandLockup.tsx` — React Native port of the web `BrandLockup` component. Uses the same crop-fraction spec (mark / wordmark / full) and mirrors the web CSS overflow-crop technique with a `View overflow:hidden` + absolutely-positioned `Image`. Light-theme asset only (mobile is single-theme). Variants: `mark` (icon only), `lockup` (icon + wordmark, default), `full`.
- **Login screen** (`app/login.tsx`): hero section now shows `<BrandLockup variant="lockup" height={40} />` instead of the text "HOSTYLIA"; collapsed-keyboard mini-header shows `<BrandLockup variant="mark" height={28} />` instead of the text appName.
- **Student home tab** (`app/(student)/_layout.tsx`): `headerTitle` on the `home` screen renders `<BrandLockup variant="lockup" height={24} />` — keeps text title in tab bar, shows brand in top chrome.
- **Warden layout** (`app/(warden)/_layout.tsx`): `screenOptions.headerTitle` → BrandLockup lockup.
- **Parent layout** (`app/(parent)/_layout.tsx`): `screenOptions.headerTitle` → BrandLockup lockup.
- `bun run typecheck` passes after changes.

**Source files:** `src/assets/hostylia-logo.png`, `src/assets/hostylia-logo-light.png` (web project).
**Decision:** dark asset kept in `assets/brand/` for future dark-mode support but not used in components yet — all renders use light asset only.

### 2026-08-22 — Mobile emulator test accounts

- Provisioned STUDENT / WARDEN / PARENT auth users in shared Supabase project `umznrrdqduynifpatslb` (tenant Durga hostel, property Rj Group).
- Local credentials (emails, password, ids, OTP notes): `docs/TEST-ACCOUNTS.local.md` — **gitignored; do not commit; no passwords in this MEMORY file**.
- Prefer email/password for all three roles on the Expo login Email tab. Parent also has guardian phone `+919900110001` linked via `student_guardians` for a future OTP path.

### 2026-08-22 — Warden role: full 5-tab implementation

**What changed:**
- Installed `expo-camera@57.0.4` and `expo-crypto@57.0.1`
- Created `src/lib/staff-scope.ts` — `useMyStaffProperty` hook (mirrors web; reads `role_assignments` for warden's assigned property)
- Created `src/lib/ops.ts` — attendance, students, gate passes, gate events, visitors, mess menu hooks with Supabase Realtime subscriptions (unique channel IDs per instance, same pattern as web)
- Created `src/lib/complaint.ts` — complaints list, categories, comments hooks + `slaMeta`, `WARDEN_STATUS_OPTIONS`
- Created `src/lib/warden-activity.ts` — today's activity feed (attendance submissions, complaint updates/resolutions, gate pass approvals, mess publishes)
- Created `src/lib/warden-mutations.ts` — direct Supabase writes for Warden JWT (no service-role, no TanStack Start): `bulkMarkAttendance`, `decideGatePass`, `scanGatePass` (SHA-256 via `expo-crypto`), `createVisitor`, `checkVisitor`
- Converted `app/(warden)/_layout.tsx` from Stack → 5-tab Tabs: Brief, Students, Attendance, Complaints, Gate; BrandLockup header + sign-out button
- Deleted placeholder `app/(warden)/index.tsx`
- Created `app/(warden)/brief.tsx` — 6 real KPI cards (total, present, absent, pending complaints, gate pending, visitors today) + 4 quick-action cards + today's activity feed
- Created `app/(warden)/students.tsx` — FlatList with search filter, student name + admission number + room/block/bed
- Created `app/(warden)/student-detail.tsx` — detail screen (hidden tab, reachable via router.push) showing profile, allocation history
- Created `app/(warden)/attendance.tsx` — prev/next date selector, per-student collapsible cards with status picker (PRESENT/ABSENT/LATE/ON_LEAVE), remark required for non-PRESENT, bulk save via direct Supabase upsert
- Created `app/(warden)/complaints.tsx` — filtered list (status + priority chips), modal for status workflow + resolution notes + comment thread (add comments inline)
- Created `app/(warden)/gate.tsx` — 4 inner tabs: Approvals (approve/reject with confirmation), Scan (expo-camera QR with `{id,t}` payload + SHA-256 + manual pass-ID/token fallback), Visitors (register/check-in/check-out), Live Feed (realtime gate_events)
- Updated `src/theme/colors.ts` to add `success`, `warning`, `info` semantic color values
- Updated `src/i18n/en.json` + `hi.json` warden section with real keys

**QR scan:** `expo-camera` `CameraView` with `barcodeTypes:["qr"]`, QR payload `{id,t}`, SHA-256 via `expo-crypto.digestStringAsync`. Manual Pass ID + token fallback always present.

**RLS:** All reads/writes go through Warden JWT. No service-role key touched. Warden `role_assignments` scope gates property. Direct writes to `attendance`, `gate_passes`, `gate_pass_approvals`, `gate_events`, `visitors`, `complaints`, `complaint_comments` — all covered by existing Warden RLS policies.

**Known gaps / next steps:**
- Push notification wiring for gate events (deferred — M8: in-app only for v1)
- Mess menu publish UI (navigates to a web deep link for now; full mess screen deferred)
- `netsh portproxy` needed on Windows dev machine before each session (see previous session log)

### 2026-08-21 — UI visual polish pass

**What changed:**
- Added `lucide-react-native@1.33.0` — tab bar and UI icons (Home, IndianRupee, DoorOpen, UtensilsCrossed, MessageSquare, UserCircle, etc.)
- Created `src/components/illustrations/` with 7 hand-crafted SVG illustration components (react-native-svg, no third-party art):
  - `LoginHeroIllustration` — ascending building columns echoing brand logo
  - `FeesIllustration` — receipt + coin stack
  - `GatePassIllustration` — open door with QR grid + checkmark badge
  - `MessIllustration` — plate + fork/spoon thali pattern
  - `ComplaintsIllustration` — speech bubble with checklist
  - `ParentIllustration` — shield with mini building
  - `WardenIllustration` — clipboard with checklist + key badge
- Created `src/components/EmptyState.tsx` — shared reusable empty-state shell (illustration + title + desc + optional CTA)
- **Login screen** completely redesigned: hero illustration at top, scrollable card form, segmented tab (Mobile/Email), keyboard-avoiding, SafeAreaView, better accessibility labels
- **Student `_layout`** — Lucide tab icons, header Profile button (avatar circle), improved tab bar styling
- **Student Home** — greeting banner, 4 quick-status QuickTiles (2×2 grid), notice card, activity placeholder
- **Student Fees/Gate Pass/Mess/Complaints** — all now use `EmptyState` with matching illustration
- **Student Profile** — avatar placeholder, info rows (room, property), settings row (language), sign-out danger row
- **Parent screen** — illustrated shell with status tiles (4 tiles), hero trust message
- **Warden screen** — illustrated shell with brief stat cards (present/gate-passes/complaints/mess)
- **i18n** en + hi updated: new keys for greeting, tiles, empty states, parent/warden shells, auth tab labels, footer note
- Created `assets/ATTRIBUTION.md` — all illustrations are original, Lucide credited (ISC)

**Inspiration applied (not copied):**
- Indian fintech calm UI: white cards on muted #F6F8F8 bg, 2×2 tile grids, generous radius (rounded-2xl)
- Hostel/student portal: tile-based home, notice banner, activity feed placeholder
- Warden ops: clipboard/checklist motif, stat cards with semantic status icons (not brand teal)
- Parent safety apps: shield motif, trust message, large illustration with stats below

**Design decisions:**
- Brand teal (#00696F) = interactive only (buttons, active icons, CTAs) — never status fill
- Status tiles: icon = Lucide, color = semantic token (success/warning) — always icon+color together
- Warden status icons intentionally use success (#15803D) and warning (#B45309) — disjoint from brand teal per DESIGN.md
- No Lottie, no decorative loops; only static illustrations + structural Reanimated tab press (from Expo Router defaults)
- All SVG assets bundled locally, zero runtime hotlinks

### 2026-08-21 — First pass complete

- Created `D:\Projects\Hostylia\hostylia-mobile` and `git init` (no commit; plan asked for init only).
- Wrote `docs/ARCHITECTURE.md`, `PRODUCT.md`, `RULES.md`, `SCHEMA.md` (thin), `MEMORY.md`.
- Scaffolded Expo SDK **57** + Expo Router with:
  - NativeWind v4 (`global.css` Hostylia light tokens from web `styles.css`)
  - Reanimated 4 + Gesture Handler + worklets
  - TanStack Query provider
  - Supabase client + SecureStore adapter (chunked for large sessions)
  - i18n en/hi stubs + `expo-localization`
  - FlashList installed (ready for feature lists)
  - Role shells: `login`, `(student)` 5 tabs + header Profile, `(parent)`, `(warden)`, `unsupported-role`
  - Role redirect destinations aligned with web Student/Parent/Warden paths
- Verified: `bun install`, `bun run typecheck`, `expo export --platform web` (1412 modules).
- Note: TypeScript ~6.0 ships with template; `ignoreDeprecations: "6.0"` set for `baseUrl` paths.
- Subagent could not `move_agent_to_root` (parent must re-root if desired); files written via absolute paths.

---

## Known issues / blockers

- `.env` is populated with real Supabase keys (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) — auth should work; keys sourced from sibling web project.
- Admin/Accountant/Super Admin intentionally unsupported on mobile.
- Razorpay native + camera require EAS dev builds later (not Expo Go).
- Conversations/messaging blocked until web service-role paths become RPC/Edge (see ARCHITECTURE).
- Phone OTP on mobile depends on Supabase Auth SMS; use email/password test accounts in `docs/TEST-ACCOUNTS.local.md` for reliable emulator login.

---

### 2026-08-22 — Login Lux UI redesign + redundant title cleanup

**What changed:**

- **`app/login.tsx`** — Full redesign matching Lux UI reference:
  - Removed `LoginHeroIllustration` hero. New layout: decorative background + logo zone above a floating card.
  - `LoginBackground` (see below) absolutely positioned behind content.
  - `BrandLockup variant="lockup" height={40}` centered in the upper zone; collapses to `mark` (26dp) when keyboard is open.
  - White card (`bg-card`, `borderTopRadius: 28`) fills the bottom of the screen — "slides up from bottom" aesthetic. Shadow adds subtle elevation.
  - `GradientButton` component: SVG `LinearGradient` (#00696F → #00B4B4, left-to-right) on a Pressable for the CTA. Width computed from `screenWidth - insets - 48` (card px-6).
  - `IconInput` component: icon on the left inside a flex-row field (Phone / KeyRound / Mail / Lock icons from lucide).
  - Segmented tabs (Mobile | Email) redesigned as pill-shaped with solid `primary` background on active tab (icon + label), transparent inactive.
  - **Forgot Password** link added to email mode — calls `supabase.auth.resetPasswordForEmail`.
  - Terms footer: `ShieldCheck` icon + "By signing in you agree to Hostylia's **Terms of Service** and **Privacy Policy**." (teal links, visual only).
  - **No Google OAuth** button (not implemented).
  - All auth logic (phone OTP + email/password + resolveAndGo routing) preserved exactly.
  - `bun run typecheck` passes.

- **`src/components/LoginBackground.tsx`** (new): Purely decorative SVG background.
  - Two soft organic blob shapes (top-left, top-right) with teal/cyan `LinearGradient` at 3–22% opacity.
  - Dot grid accents (left mid-height, right upper corner) — `#00B4B4`, 6–25% opacity.
  - `pointerEvents="none"` — never intercepts touch events.
  - Fixed `375×812` viewBox with `preserveAspectRatio="xMidYMid slice"` — scales to any screen.

- **`app/(parent)/index.tsx`** — Removed the `"Parent Dashboard"` + subtitle `<View>` header block. The screen content (illustration + trust message + status tiles) communicates context without the redundant role label. The Stack header still shows BrandLockup.

- **`app/(warden)/index.tsx`** — Removed the `"Daily Brief"` + subtitle `<View>` header block. Same rationale — illustration + stat cards are self-describing.

- **`src/i18n/en.json` + `hi.json`** — New `auth.*` keys: `welcomeBack`, `welcomeSubtitle`, `tagline`, `signIn`, `forgotPassword`, `forgotPasswordSent`, `enterEmailFirst`, `termsPrefix`, `termsService`, `termsAnd`, `privacyPolicy`.

**Design decisions:**
- Brand teal gradient (#00696F → #00B4B4) only on the CTA button — never used as a status color elsewhere.
- Active tab uses solid `primary` (#00696F) — close to the reference's dark teal pill, avoids needing a gradient for a small element.
- Bottom safe-area handled via `useSafeAreaInsets().bottom` inside the card `paddingBottom`.
- Forgot Password surfaces success/error via the existing `error` state slot — no extra state variable.

---

## Next step

1. Wire Student Home tiles to real Supabase (allocation query, fee due RPC, mess schedule).
2. Fees: Edge `razorpay-create-order` + webhook flow; replace empty state with invoice list.
3. Gate Pass: QR request form + `{id,t}`-signed QR display; replace empty state.
4. Mess: attendance mark + daily menu display.
5. Complaints: raise form + status timeline.
6. Parent: child switcher + `can_*` flags + real status.
7. Warden daily brief: camera scan + attendance batch mark.
8. EAS Build setup for dev/preview/production profiles.

---

### 2026-08-25 — HeroUI Native + Uniwind + OTP screen redesign

**What changed:**
- Migrated styling from NativeWind → **Uniwind + Tailwind CSS v4** (`metro.config.js` `withUniwindConfig`, babel without NativeWind preset, `global.css` `@import` + `@theme` tokens).
- Installed **`heroui-native`**, `uniwind`, `tailwind-variants`, `tailwind-merge`; removed `nativewind` + `tailwind.config.js`.
- Root `app/_layout.tsx`: `HeroUINativeProvider` under existing `GestureHandlerRootView`; `SafeAreaListener` → `Uniwind.updateInsets`.
- **`app/otp.tsx`** rebuilt to mock layout: back link, “Verify OTP”, bold phone, HeroUI `InputOTP` (6 slots), blue Resend, orange pill Verify CTA, change number; keeps `123456` dev stub.

**Run:** `bun start` then Android/iOS. Clear Metro cache once after the Uniwind migration (`bunx expo start -c`).

---

### 2026-09-11 — Android before-launch hardening

- Production OTP stub is `__DEV__` only (`src/lib/dev-otp.ts`); debug ingest is a no-op in release.
- `app.json` / `eas.json`: package `com.hostylia.mobile`, `version` 1.0.0, `versionCode` 1, splash, status bar, camera permission strings, HTTPS-only, R8 minify, production AAB profile.
- In-app Privacy / Terms / Delete-account links → `https://hostylia.com/...`. Session expiry redirects to login. Offline banner.
- Removed MSG91 keys from mobile `.env.example` and local `.env` (SMS stays on hub Edge `send-sms-hook`).
- Checklist: `docs/ANDROID-LAUNCH-CHECKLIST.md`.

**Next step:** EAS production AAB, Play Console forms, Digital Asset Links, live Razorpay + MSG91 secret verification, real-device QA.

---

### 2026-12-29: No motion, dark-mode fix, simpler onboarding

- **No animation anywhere** (owner decision, RULES §6): screen transitions, sheets, modals, toasts, reveals, skeleton shimmer, press scaling, sliding segments, startup bar. `SegmentedControl` is now one JS control on all platforms (the native ones animate).
- **Dark mode:** `SafeAreaView` ignores Uniwind `className`, so Access pending, Not found and the root error screen had no background. They now use `style`, and `NavigationTheme` in `app/_layout.tsx` gives React Navigation the app colours.
- **Onboarding:** "Step 1 of 2" on the OTP path; the auth header no longer resizes with the keyboard; tapping the button without consent explains why; "Change mobile number" keeps the number; a rejected code clears; Access pending shows the sign-in phone / email with Share, a Student / Parent / Staff choice, and re-checks when the app returns to the foreground.
- Needs a new EAS build: build 1.0.0 (7) does not contain this.

---

### 2026-12-29: Smooth transitions, sheet fix, one glass look for students

Follow-up to the entry above after testing on a phone; it replaces its "no animation anywhere" rule (RULES §6).

- **Sheets** opened by themselves on the first visit of a page and did not close: caused by `ReducedMotionConfig` plus the 1 ms sheet animation. Both are gone; a closed `Sheet` is not mounted.
- **Transitions:** pushed pages slide, tabs and shells fade, toasts and dialogs fade.
- **Cards and tab bar:** the corner sheen and the shadows are removed (tokens `cardSheen`, `cardShadow` too). The sheen was also the bluish tint on the complaints list.
- **Glass everywhere for students:** profile details, edit profile, KYC, attendance, leave, move-out, notices, agreement, change password, notification settings and the inbox now share the ground, header and surfaces of Home (`src/theme/glass-ground.ts`, `useInsetSurface`). Staff and parents keep the solid look on the shared screens.
- **`appAlert`** (`src/design/AppDialog.tsx`) replaces every native `Alert`.
- Needs a new EAS build: build 1.0.0 (7) does not contain this.

---

### 2026-12-29: Drawer scrolling, receipt PDF, KYC documents open

- **Drawers with fixed height did not scroll:** HeroUI's content view registers itself with gorhom after the scroll view, so an upward drag over-dragged the sheet and locked the list. `Sheet` now passes a no-op `focusHook` and `enableOverDrag={false}`. This applies to every sheet with `snapPoints`.
- **Receipt / invoice PDF:** the data loaded but the share step failed and was reported as a loading error. The PDF is now written to the app cache under its own name (`document-files.ts`, cleared on sign-out); if Android cannot share it, the system print screen opens ("Save as PDF"). Failures are logged with their step.
- **KYC:** a student opens their own submitted document from Profile > KYC and from KYC documents (`KycDocumentViewer`, own RLS session).
- Login links are short and role-neutral: "Use Gmail" / "Use mobile number".

---

### 2026-12-29: Continue with Google

- Login has "or" + **Continue with Google** under both sign-in methods; the Terms consent is required for it too. It ends in the same post-login pipeline, so an existing account with the same email opens its own workspace and an unknown email lands on Access pending.
- `src/features/auth/google-sign-in.ts` (PKCE, system browser), `app/+native-intent.tsx` (keeps the return link away from the router), `GoogleSignInButton`.
- **Supabase dashboard > Authentication > URL Configuration** must list `hostylia://auth/callback` (builds) and, for Expo Go only, `exp://<computer ip>:8081/**`.
- No new native module, but build 1.0.0 (7) does not contain this.
- Login shows no biometric hint, and the method link is a small "Use email" / "Use mobile number" (owner request).
- Login and OTP are centred vertically (`AuthScaffold isCentered`) and stay put when the keyboard opens; the "Step x of 2" label is gone from login and OTP (owner request).
- Login and OTP point to the hostel warden for an invite instead of Hostylia support (owner request).
