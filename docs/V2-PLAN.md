# Hostylia Mobile v2: Plan

**Status:** draft for approval. Written 2026-12-07 and checked against both codebases and the live database by an adversarial review.

**Supersedes** mobile MEMORY decisions:
- M1: Admin stays web
- M8: in-app notifications only
- M9: build order

**Repos:** web = `hostylia-residence-hub` (W); mobile = `hostylia-mobile` (M).

---

## 1. Where we are

The mobile app was last changed on 2026-09-11. Since then the web has had about 3 months of work and the live database has 132 migrations, matching the web repo.

The mobile Supabase client is untyped, so `tsc` reports 0 errors while the following fail or misbehave at runtime:

| # | Problem | Where |
|---|---|---|
| 1 | Warden gate approve/reject selects `expected_return_at`. The column is `expected_in_at`. This typo has always been there, and the web has the same typo in its SMS. | `M src/lib/warden-mutations.ts:70,107`; `W src/lib/operations.functions.ts:216`; `W supabase/functions/_shared/msg91.ts` |
| 2 | Every notification sent from mobile gets a 401 from `send-notification`, which requires an internal secret. | `M src/lib/dispatch-notification.ts` |
| 3 | Avatars use `getPublicUrl`, but the `avatars` bucket is now private. | `M src/lib/student-profile.ts:42`, `app/(warden)/profile.tsx:249`, `StudentProfileButton.tsx:26` |
| 4 | Attendance saves the whole roster. If any student is on approved leave, the leave guard rejects the whole batch. ON_LEAVE is also offered as a manual choice. | `M app/(warden)/(tabs)/attendance.tsx:45,400` |
| 5 | The warden complaint picker offers OPEN, WAITING_FOR_STUDENT and CLOSED, which are never valid targets for staff. ASSIGNED is valid only from OPEN/REOPENED. RESOLVED needs a summary of at least 3 characters. | `M src/lib/complaint.ts:191` |
| 6 | The warden permission resolver allows everything. The DB rule is: with an empty permission bag, only 5 modules are allowed; with a non-empty bag, missing keys count as true. | `M src/lib/staff-scope.ts:38`; port `W src/lib/warden-permissions.ts` |
| 7 | KYC is treated as complete after one document. The DB hides every student module until all documents are VERIFIED. There is no KYC upload screen. | `M src/lib/student-queries.ts:115` |
| 8 | Agreement signing does not create the first deposit/rent invoice and does not set `signed_by_user_id`. | `M app/(student)/_layout.tsx:55` |
| 9 | In Razorpay simulation mode the response has no `order_id`, so the app throws even though the payment was recorded. | `M src/lib/student-payments.ts:42` |
| 10 | Editing or deleting a mess menu fails once it has feedback. | warden mess screen |
| 11 | Parent screens use columns and actions that no longer exist: `notices.audience` (now `audience_type`), `invoices.description` (does not exist), and parent gate-pass approve (removed 2026-11-27). | `M app/(parent)/index.tsx:125`, `payments.tsx:215`, `gate-pass.tsx:85` |
| 12 | The student gate-pass form still sets PENDING_PARENT for minors. The DB rewrites it to PENDING_WARDEN, so this is dead logic. | `M app/(student)/(tabs)/gate-pass.tsx:176` |
| 13 | The student notices feed shows every audience: Parents, Wardens, and other students' custom notices. The RLS policy is tenant-wide and has no audience filter. | `M src/lib/student-queries.ts:293`; policy `notices read published in tenant` |
| 14 | "Today" is calculated in UTC, so between 00:00 and 05:30 IST it is the previous day. This happens in 8 places, including attendance. | 8 files |
| 15 | Invited staff are never activated (`activateMyInvites` is missing), so a warden's first mobile login is a dead end. | `M src/lib/role-redirect.ts` |
| 16 | There is no email/password login, so wardens and admins invited by email cannot sign in. | `M app/login.tsx` |
| 17 | Sign-up creates an account with no admission or student row (an orphan). | `M app/signup.tsx` |
| 18 | A first-time parent is never linked to their guardian record and lands on `unsupported-role`. | `M src/lib/auth-session.ts` |

**Security issues found during the review.** These are existing problems that affect the web today.

| ID | Issue |
|---|---|
| S1 | **Cross-tenant refund lock.** `refunds_student_insert` only checks `can_student_edit_finance(student_id)`, and `fn_refunds_guard_amount` never checks that the payment belongs to that student/tenant/property. A student can file a refund against any `payment_id` and lock its refundable balance. (Files: `W 20261125065223`, `20261125102724`.) |
| S2 | **Notices leak.** The RLS policy shows every audience to every tenant member (see #13 above). |
| S3 | **Accountant student access.** Accountants read whole `students` rows tenant-wide with no property scope. There is no secure view, although CLAUDE.md asks for one. This is pre-existing; v2 does not widen it. **Fixed by B25 (2026-12-08, Collab, decision D-S3):** finance-only Accountants read no `students` / `guardians` / `student_guardians` rows and get the finance identity through SECURITY DEFINER RPCs scoped to their properties; both apps use them. |

**Foundation.**
- Stack: Expo SDK 57 with the new architecture, RN 0.86, expo-router, Uniwind + Tailwind v4, HeroUI Native and TanStack Query.
- The tab bars and headers are custom JS components. The "glass" effect uses only expo-blur.
- NativeTabs is the `expo-router/unstable-native-tabs` subpath. `expo-glass-effect`, `@expo/ui` and `expo-symbols` are dependencies of expo-router 57; they must be declared explicitly.
- There are 361 inline hex colour values.

---

## 2. Decisions (locked in the 2026-12-07 interview)

| ID | Decision |
|---|---|
| V1 | **Roles.**<br>• Full portals for **Student**, **Warden**, **Hostel Admin** and **Parent**.<br>• A **read-only** portal for **Accountant**.<br>• **Super Admin** gets a polished "continue on web" hand-off. |
| V2 | **Parent is fully alive.**<br>• Web parity, at the same design quality.<br>• Live in/out status with push alerts.<br>• Leave visibility (new RLS).<br>• Emergency contact: the hostel office, plus the on-duty warden through a new RPC.<br>• No parent gate-pass approval (removed on web by design) and no mess menu. |
| V3 | **Hostel Admin = tier A + B.**<br>• A: dashboard, property switcher, Approvals hub (KYC, refunds, leave), complaint triage/assign/resolve/reopen, student search and detail with verify/reject, notifications.<br>• B: read-only finance (including Revenue & Collections, labelled "collections only, not P&L"), reports, vacancy and property overview, staff on duty, support replies.<br>• Tier C stays on web behind "Continue on web". |
| V4 | **Admin also gets the full warden toolset** under an Operations tab. |
| V5 | **Login.**<br>• Phone OTP or email/password for every role.<br>• Forgot password sends a Supabase email link that finishes on web.<br>• Google sign-in is removed.<br>• Optional Face ID / fingerprint unlock of a saved session. |
| V6 | **No in-app sign-up.**<br>• "Apply to a hostel" opens the web `/apply/{property}`.<br>• An "Access pending" screen for users who are not linked yet. |
| V7 | **Backend work** is additive and backward-compatible, on a branch in the web repo. Web flows change only where that fixes a bug or prevents double notifications. The owner reviews and deploys. |
| V8 | **Release.**<br>• Hold the Play launch of the current build.<br>• Ship v2 on Android and iOS together, through Play internal testing and TestFlight. |
| V9 | **Look.**<br>• **iOS 26+:** real Liquid Glass (NativeTabs, native headers, `expo-glass-effect`).<br>• **Older iOS:** blur fallback.<br>• **Android:** the system **Material 3 bottom navigation**, tinted in brand colours. Headers, sheets, toasts and floating buttons get a frosted look. Material 3 motion and the predictive back gesture. |
| V10 | **Theme.**<br>• Web palette exactly: teal in both modes, web status tokens.<br>• System font for UI text; Fraunces only for the wordmark and hero numbers.<br>• Follows the OS, with a Settings override that also drives native bars. |
| V11 | **Navigation.**<br>• 5 native tabs per role (§4).<br>• Avatar top-left opens Profile & Settings; bell top-right opens Notifications. |
| V12 | **Notices composer at full parity**: audience, channels, priority, expiry and schedule, plus archive/restore/cancel/delete. Implemented in the `publish-notice` Edge Function. |
| V13 | *(Amended by WFP1, web `20261212090000`: a Warden can also hold `payments_view` (payment history and deposit ledger on the student), fee-template, invoice and refund-request keys, all off by default. The warden Finance workspace stays on web.)* **Staff money actions, permission-gated exactly as on web.** A default warden sees none of these unless the admin grants them.<br>• Read-only dues per student (`invoices_view`; under PRM1 `payments_view` is no longer a Warden key, so a warden never sees payment history).<br>• Record cash payment (`payments_create` + `invoices_view` = the Warden "Cash collection" toggle, off by default — PRM1 amendment 2026-12-09; through the B12 Edge Function).<br>• Vacancy view (`rooms_beds_view`).<br>• Staff give notice (`allocations_edit`).<br>• Allocation, bed swap and the move-out wizard stay on web.<br>• Admin gets all of these. |
| V14 | **Complaint photos visible to staff.** The storage policy already exists, so build only the viewer: on mobile **and** in the web staff complaint sheet. |
| V15 | **Workspace switcher** in Profile, shown only when the user has more than one role or tenant. RLS checks membership per row, so client-side switching is safe. |
| V16 | **Sentry** for React Native, with PII scrubbing and EAS source maps. Remove the debug logger and stray debug files. No product analytics. |
| V17 | **Payments.** *(Superseded 2026-12-17: Easebuzz replaced Razorpay. The app opens Easebuzz's hosted page in `react-native-webview` with UPI-intent handling, the order comes from `easebuzz-create-order`, and there is no native SDK. The text below is the original decision.)*<br>• Native Razorpay SDK with UPI intent, **subject to a Phase-0 compatibility spike on RN 0.86 / new architecture**. If the spike fails, fall back to checkout in `react-native-webview` with UPI-intent handling.<br>• The order still comes from `razorpay-create-order`.<br>• Success is confirmed **only** by the webhook.<br>• Receipts are rendered on the device (`expo-print`) and shared.<br>• The app never calls `generate-receipt`. |
| V18 | **Push notifications in v2**, driven from `notifications` inserts (§6 B16). |

**Defaults chosen without asking (veto any):**
- **D1.** ~~Keep en/hi with an in-app language switch.~~ **Superseded by D-EN (owner decision 2026-12-08):** English only in both apps and in every notification/push. No Hindi locale, no language switcher, no saved language, no server-side push localization; the i18n plumbing (`t()` keys + `en.json`) stays.
- **D2.** Replace the mobile-only room-change sheet with a "Room change" complaint category.
- **D3.** Online-only, with an offline banner and cached reads. No offline writes.
- **D4.** Refactor in place on a `v2` branch.
  - **Keep:** the SecureStore session adapter, the Uniwind/HeroUI bridge, the 712 i18n keys, the QR scanner, the SVG illustrations and the `routes.ts` pattern.
  - **Extend:** the existing `src/theme/tokens.ts`. Do not add a second tokens file.
- **D5.** Use HeroUI Native for form primitives only.
  - Use one bottom-sheet system: `@gorhom/bottom-sheet`, the HeroUI peer, with a glass background.
  - Dates use the native picker from `@expo/ui`.
  - HeroUI overlays are verified over native modal routes on Android.
- **D6.** One property-timezone helper, `propertyToday(tz)` / `formatInProperty(tz)`, replaces all UTC date keys.
- **D7.** Student refund requests stay an RLS insert **only after the S1 fix** (B20).
- **D8.** The KYC gate calls the authoritative RPC `is_student_kyc_verified`.
- **D9.** Fix the notices leak in the DB (B13). Keep reads for staff with an empty permission bag, for accountants, and for CUSTOM recipients via `notice_recipients`.
- **D10.** Use a typed client (`createClient<Database>`). Types are **generated from the live project** with Supabase MCP, not copied from the web `types.ts`, which is stale: it is missing `fn_parent_linked_children`. Regenerate after every backend batch.
- **D11.** Turn off Razorpay simulation mode in production. It records CAPTURED payments with no webhook. Mobile handles it only in test builds.

**Owner decisions (2026-12-08, binding; they supersede anything above that conflicts):**
- **D-EN.** English only, in both apps (mobile and web) and in every notification, push and SMS. Supersedes D1 and every en/hi requirement in this plan (kept struck through for history). Removed: `hi.json`, the Hindi iOS permission strings (`locales/hi.json`, `expo-localization` plugin), device-locale detection, the Language row in Profile & Settings, the saved-language SecureStore key (deleted once at startup), Hindi-specific layout code (Eyebrow tracking, chart padding, picker locale) and the re-register-on-language-change push path. Kept: i18next + `t()` keys + `en.json` (checked by `node scripts/check-i18n-keys.mjs`), en-IN formatting (`APP_LOCALE` in `src/lib/format.ts`). `fn_register_push_token` ignores `p_locale` and stores `'en'`.
- **D-ADMIN-GATE.** Wardens are the actors for gate passes and late returns and keep getting every `GATE_PASS_REQUESTED` / `LATE_ENTRY`. Hostel Admins are accountable and get: (a) **fallback**, the same rows immediately when the property has no active, unrevoked, not-suspended warden whose gate permission and property/block scope cover it; (b) **escalation**, one `GATE_PASS_ESCALATED` per pass when it is still pending past the property threshold (default 30 min, `properties.gate_pass_escalation_minutes`, earlier when the out time falls inside that window), from the bounded, idempotent cron scan `gate-pass-escalation-scan`; (c) **opt-in**, `notification_preferences` (self-only RLS) with "every gate pass request" / "every late return" for admins and per-category push mutes (gate, fees, complaints, notices, chat, general) for everyone. Critical events are never muted: `GATE_EVENT`, `GATE_PASS_OVERDUE`, `GATE_PASS_ESCALATED`. Mutes stop push only, never the in-app row. Same settings and meaning on web (profile Notifications card) and mobile (Notifications screen). Backend item **B23** (`20261208092000`, contract §B23).
- **D-TAKEOVER.** Never silently re-link a guardian (or student) record that is already linked to another profile. Account linking that finds such a record creates a staff review item and an audit entry instead, and the user lands on Access pending until staff resolve it. Applies to `post-login-link` / `fn_post_login_link` (B5) and any later linking path. **Implemented for guardian records in B24 (2026-12-08, Collab):** `guardian_link_reviews`, `fn_resolve_guardian_link_review`, `GUARDIAN_LINK_REVIEW` admin notification, web admin dashboard review card; web sign-in uses the same SQL once B5 is live. Hardened after review (2026-12-08): reviews are visible / resolvable only by admins who answer for the guardian (tenant-wide, or scoped to a property of one of the guardian's live children); a DISMISS stands while the record keeps the same owner (no re-alert on every app start); `20261208092300` makes the reviewed RELINK the only way a user session can move `guardians.profile_id` (UNLINK by an answering admin is allowed and audited; every other write, including a warden / admin PATCH, gets `GUARDIAN_RELINK_REVIEW_REQUIRED`). Student records were already never taken over (`fn_post_login_link` links a student only when `profile_id` is null and the match is unambiguous).
- **D-S3 (2026-12-08, Collab, senior-developer decision under "make both apps collaborative").** An Accountant sees students only as a **finance identity**: name, admission number, status, archived flag, portal-account flag and the current stay's finance terms (room / bed label, dates, fee plan, rent / deposit snapshots), for the properties they are assigned to (or every property of the tenant when the assignment has no property). Never phone, email, date of birth, photo, academic data, guardians or KYC. Tiers: (a) **finance-only Accountant** (the default): no base-table reads of `students`, `guardians`, `student_guardians`; screens use `fn_student_finance_labels` / `fn_student_finance_directory` / `fn_student_finance_counts`. (b) **Accountant explicitly granted a student-facing module** (`students_*`, `attendance_*`, `complaints`, `gate_passes_*`, `visitors_*`, `gate_events`, `mess_menus` set to `true` on a property): full `students` rows for that property only (those modules need them); guardians and link rows only with a `students_*` key. (c) **Every other role:** unchanged. Receipts / invoices printed by a finance-only Accountant carry no student phone / email line. Backend item **B25** (`20261208092200`, contract §B25).

---

## 3. Target mobile architecture

```
app/
  _layout.tsx                    providers, Sentry, theme (Uniwind + Appearance), splash, push listener
  index.tsx                      session → activateMyInvites → workspace → permissions → role group
  (auth)/login.tsx               Phone | Email segments · forgot password · biometric unlock
  (auth)/otp.tsx
  (auth)/access-pending.tsx
  (auth)/web-handoff.tsx         Super Admin
  (student)/_layout.tsx          NativeTabs (permissions resolved BEFORE mount)
  (student)/home/_layout.tsx     per-tab Stack → native large title + transparent header
  (student)/home/index.tsx
  (student)/fees/…  gate-pass/…  mess/…  complaints/…
  (warden)/…  (admin)/…  (accountant)/…  (parent)/…   same pattern
  (shared)/…                     modal/stack routes reused across roles: profile sheet,
                                 notifications, notice detail, complaint detail, student detail …
src/
  lib/supabase.ts                typed client
  lib/db.types.ts                generated from the live DB, never hand-edited
  features/<domain>/             queries.ts · mutations.ts · components/ · permissions.ts
  design/                        GlassSurface, Screen, Card, StatTile, TonePill, StatusBadge
                                 (colour + icon), Sheet, EmptyState, Skeleton, SegmentedControl,
                                 ListRow (swipe actions), Avatar, haptics
  theme/                         tokens.ts (extended to the web palette), preference.ts
  i18n/
```

**Rules**

- NativeTabs has no header options, so each tab is a folder with its own `_layout.tsx` Stack.
- Hiding tabs dynamically remounts the navigator and resets its state. So permissions and role are resolved behind the splash screen **before** the tabs mount, and are re-resolved only on a workspace switch.
- The theme override calls both `Uniwind.setTheme` and `Appearance.setColorScheme`, so native tabs, headers and glass follow it. Native bar colours come from `useCSSVariable`.
- Staff screens are role-agnostic modules that receive `{ propertyId, permissions }`.
  - Warden permissions are a port of `warden-permissions.ts`, keeping both the empty-bag and non-empty-bag branches.
  - Admin permissions are all true.
  - Accountant permissions are finance read-only.
- Query keys are `[tenantId, propertyId, domain, …]`.
  - Clear them on a workspace or property switch and on logout.
  - No optimistic updates on money.
- Privileged actions go only through Edge Functions or RPCs. The app never holds the service-role key or the internal dispatch secret.

---

## 4. Navigation per role

| Role | Tab 1 | Tab 2 | Tab 3 (centre) | Tab 4 | Tab 5 |
|---|---|---|---|---|---|
| Student | Home | Fees | Gate Pass | Mess | Complaints |
| Warden | Brief | Students | Attendance | Complaints | Gate |
| Hostel Admin | Dashboard | Approvals | Operations | Students | Finance |
| Accountant (web order) | Dashboard | Students | Payments | Invoices | Refunds |
| Parent | Home | Gate Pass | Attendance | Fees | Chat |

- On web, Parent has Complaints as tab 5. Mobile uses Chat, as you chose, and moves Complaints to a Home quick action and the Profile sheet.
- The warden tab set is permission-safe: all five are in the empty-bag defaults.
- If a student module is switched off, its tab is not rendered.

**Header.** The avatar sits top-left, then the large title, then the bell with an unread badge. Admins also get a property-switcher pill.

**Profile & Settings sheet.**

| Role | Items (shown only when permitted) |
|---|---|
| Student | Notices, Leave, Attendance, Refunds, KYC documents, Give notice |
| Warden / Admin | Notices, Mess, Reports, Activity, Staff, Vacancy, Messages |
| Accountant | Deposit ledger (read), Reports, Fee plans (read) |
| Parent | Complaints, Notices, Leave, Emergency contact, Child switcher |

Then, for every role: Theme, Face ID, Change password, Switch workspace, Legal, Account deletion, Sign out.

**Admin Operations tab.** A hub with segments for Brief, Gate, Attendance, Mess and Visitors.

---

## 5. Design system

**Tokens**
- Port the web `styles.css` semantic tokens (light and dark) into `global.css` and `src/theme/tokens.ts`.
- Replace all 361 hex literals with those tokens.
- Status is always shown with colour **and** an icon.
- The teal gradient is used only for the brand mark and the occupancy visual.

**`GlassSurface`**
- **iOS 26+:** `GlassView`, gated on `isLiquidGlassAvailable()`.
- **Older iOS:** `BlurView` (system material).
- **Android:** `BlurView` + a tonal wash + a hairline border.
- Use it on headers, toolbars, floating actions, sheets and toasts. **Never on content cards**, which use solid tonal surfaces.

**Shell**
- **iOS:** NativeTabs (glass), with SF Symbols, badges and `minimizeBehavior="onScrollDown"`.
- **Android:** NativeTabs (Material 3 bar, brand-tinted indicator and ripple).
- Native large-title Stack headers with content scrolling under the header.
- Remove `StudentTabBar`, `WardenTabBar`, the `*ScreenHeader` components and the layout `insets.top` padding.

**Feel**
- Swipe-to-approve rows, context menus and native date/time pickers.
- Reanimated layout transitions.
- `expo-haptics` on confirm.
- Shimmer skeletons.
- `expo-image` with a blurhash placeholder.

**Platform fixes**
- The status bar follows the theme: fix both `app.json` `androidStatusBar` and `app/_layout.tsx:69`.
- Add `expo-system-ui`.
- Set `predictiveBackGestureEnabled: true`.

**Accessibility**
- Font scaling and touch targets of at least 44 pt.
- Contrast checked in both themes.
- Screen-reader labels on icon buttons.

**Reference screens first**, reviewed on a real iOS 26 device and an Android device before scaling out:
1. Login
2. Student Home
3. Gate-pass sheet + QR
4. Warden Brief
5. Approvals list (swipe)

---

## 6. Backend work in the web repo (V7), branch `feat/mobile-v2-backend`

**For every item:**
- RLS test pairs in `supabase/tests/rls_tests.sql`.
- Regenerate types from live and copy them to mobile `db.types.ts`.

| ID | Item | Kind | Notes |
|---|---|---|---|
| B20 | **Refund ownership guard (S1)** | migration | Trigger on `refunds` insert. It derives and asserts `tenant_id`, `property_id` and `student_id` from `payment_id`. Fixes the web too. |
| B13 | **Notices audience RLS (S2)** | migration | Students and parents see only their audience (ALL / STUDENTS / PARENTS, CUSTOM via `notice_recipients`). Staff and accountants keep their reads. |
| B1 | **Notification triggers** (SECURITY DEFINER, reusing `fn_enqueue_in_app_notification`) | migration + web edit | Events:<br>• gate pass approved/rejected → student + guardians<br>• gate OUT/IN/LATE → guardians + wardens<br>• visitor at gate → student<br>• **KYC submitted → wardens/admins** (currently missing)<br><br>**At the same time, remove** the web's own `gate_event`/`late_entry`/`visitor_gate` dispatch in `operations.functions.ts`, so nobody is notified twice. Fix the `expected_return_at` typo in the web SMS. |
| B2 | `fn_decide_gate_pass(pass_id, decision, reason)` | RPC | Hardening: row lock + `gate_pass_approvals`. RLS already permits the update. |
| B3 | `gate-scan` Edge Function → `fn_scan_gate_pass(pass_id, token, direction, idempotency_key)` | EF + RPC | Server-side hash compare. Expiry is enforced **for OUT only**, as on web; null expiry falls back to `expected_in_at`. Status flip + `gate_events` insert, idempotent via `UNIQUE(tenant_id, idempotency_key)`. |
| B4 | `accept-agreement` | EF | Sign + `advance_allocation_after_signing` + first invoice. Ports `acceptAgreementClickwrap`. |
| B5 | `post-login-link` | EF | Guardian ↔ profile link by verified phone, student admission confirm, public-applicant link. `activateMyInvites` runs client-side under RLS. |
| B6 | `send-phone-otp` | EF + hook | `check_rate_limit` + `phone_registration_state`. The rate limit is **also enforced in `send-sms-hook`**, because clients can call `signInWithOtp` directly. |
| B7 | `publish-notice` | EF | Actions: publish, edit, archive, restore, cancel, delete; audience helpers (blocks, student search, preview); channel availability. Ports `notice.functions.ts` and `notice-audience.functions.ts`.<br>An interim path exists: insert as `SCHEDULED` with `publish_at = now()`, and the 5-minute cron fans out on every channel. |
| B8 | `open-parent-chat` | EF | Ports `openParentWardenConversation` without depending on the `student_guardians.can_view_child_profile` flag. Send and mark-read are already direct RLS. |
| B9 | `fn_register_kyc_document` | RPC | Owner-checked insert + soft-delete of the owner's REJECTED documents of the same type. There is no student UPDATE policy on `documents` today. |
| B10 | `fn_discard_own_failed_complaint` | RPC | Owner only, very recent, nothing attached. |
| B11 | `fn_update_student_details`, `fn_update_guardian_details` | RPC | E.164 phone numbers, uniqueness, audit. |
| B22 | `fn_admin_update_complaint` (assign/edit with audit) | RPC | Ports the audit in `saveAdminComplaint`. |
| B12 | `record-cash-payment` | EF | Calls `record_manual_payment`, which already checks `can_create_payments`. Adds an **idempotency key**, the `MANUAL_PAYMENT_RECORDED` audit row and the receipt document.<br>Also extends `generate-receipt` access to staff who have `can_create_payments`; wardens get a 403 there today, silently on web too. |
| B14 | Complaint photos | web UI + migration | Web staff photo viewer (the staff storage policy already exists). **New:** parent `complaint-media` insert/read policies, for parent complaints with photos. |
| B15 | Parent reads | migration + RPC | `leave_requests` parent read policy (link + flag). `fn_parent_hostel_contacts(student_id)` returns the office contact and the on-duty warden. |
| B16 | **Push** | migration + EF | • `device_push_tokens` table (RLS self-only).<br>• An **AFTER INSERT trigger on `notifications`** enqueues `background_jobs`.<br>• A scheduled `push-dispatch` Edge Function sends through the Expo Push API in bounded batches, with idempotency and dead-token pruning.<br>Most notifications bypass `send-notification`, so push cannot live there. |
| B17 | Guardian lookup fix in `razorpay-create-order` **and** `generate-receipt` | EF fix | Support guardians in several tenants (today `.maybeSingle()` / `.limit(1)`). Check `guardians.deleted_at`. |
| B21 | `fn_approve_refund`: reason mandatory | migration | CLAUDE.md requires a reason for refund decisions. Today `p_reason` is optional in both the DB and the web schema. Also update the web form. |
| B18 | Admin support replies | RPC | Tier B; may slip to v2.1. |
| B23 | **Notification preferences + admin gate alerts (D-ADMIN-GATE)** | migration + web UI | `notification_preferences` (self-only RLS), RPCs `fn_get_notification_preferences` / `fn_update_notification_preferences`, admin fallback / opt-in recipients for `GATE_PASS_REQUESTED` / `LATE_ENTRY`, `GATE_PASS_ESCALATED` cron scan, push mutes in the B16 enqueue (critical gate events never muted). Web: profile Notifications card, `/admin/gate`. |
| B25 | **Accountant student finance directory (S3, D-S3)** | migration + web + mobile | `20261208092200`: `fn_student_finance_labels` / `fn_student_finance_directory` / `fn_student_finance_counts` / `fn_student_finance_name`, "students accountant read" replaced by a property-scoped, grant-gated policy, `guardians_select_scoped` and `student_guardians_select_scoped` exclude finance-only Accountants, `fn_aging_invoices` and `fn_add_student_charge` resolve students through the finance identity. Web and mobile finance screens fill missing `students` embeds from the labels RPC and list students through the directory RPC. Contract B25. |
| B24 | **Collab backend follow-ups (D-TAKEOVER)** | migration + web + mobile | `20261208092100`: recipient `revoked_at` / suspended hygiene, `fn_property_staff_directory`, complaint status audit trigger, refund `client_request_id` idempotency, `PAYMENT_RECEIVED`, plan-expiry cron, guardian link reviews (D-TAKEOVER), `fn_attendance_day_roster`, realtime publication additions. Web moves cash payment, gate decide / scan, notice publish and post-login linking onto the shared v2 EF / RPCs. Contract B24. |

**Config**
- Add `hostylia://` to the Supabase Auth redirect URLs.
- Serve `apple-app-site-association` and `assetlinks.json` on `app.hostylia.com`.
- Set the `EXPO_ACCESS_TOKEN` secret.

**Deploy order:** B20 → B13 → B1 → B2/B3 → B5/B6 → B4 → B9/B10 → B12/B17 → B7/B8/B11/B14/B15/B21/B22 → B16 (before Phase 6) → B18 → B23 (after B16; redefines B1.2 and B16 functions) → B24 (after B23; redefines notification functions from 090300 / 091700 / 092000).

---

## 7. Phases

Phases 0 and B run in parallel. After that the phases run in order.

### Phase 0: Foundation and contract (mobile)

1. **Branch and spike.**
   - Create the `v2` branch.
   - **Spike `react-native-razorpay` in a dev build first** (RN 0.86 / new architecture, UPI intent on Android 11+), then lock V17 or its fallback.
2. **Dependencies.** Install with `expo install`:
   - expo-glass-effect, expo-symbols, @expo/ui
   - expo-haptics, expo-image, expo-system-ui
   - expo-notifications, expo-dev-client
   - expo-document-picker, expo-image-manipulator, expo-print
   - expo-local-authentication
   - @sentry/react-native, react-native-razorpay
   - `toqr` (declare it explicitly)

   Remove `expo-auth-session` (Google).
3. **`app.json` / `eas.json`.**
   - Plugins:
     - expo-notifications: icon, colour, Android channels, `googleServicesFile`
     - Sentry plugin, plus the `SENTRY_AUTH_TOKEN` EAS secret
     - expo-local-authentication `faceIDPermission`
   - Permission strings: photo and camera text covering KYC and complaint photos.
   - iOS: `associatedDomains`, `ITSAppUsesNonExemptEncryption`, privacy manifest.
   - Android:
     - `<queries>` for UPI apps
     - ProGuard keep rules for `com.razorpay.**` (minify is on)
     - `predictiveBackGestureEnabled: true`
     - Theme-aware status bar
   - EAS: iOS build/submit profiles with the Xcode 26 image. `appVersionSource: remote` already exists, so use remote auto-increment and do not set `buildNumber`.
4. **Typed client (D10).** Fix every compile error it surfaces.
5. **Hotfix the data layer.** Fix #1–#14 and #16–#18 at the query/mutation level (#15 is handled in step 6). This covers columns, signed URLs, attendance diff-save excluding leave rows, transitions, the permission port, the KYC RPC, the timezone helper, the notices filter and removing the parent approve action.
6. **Auth rework.**
   - Phone/Email login and forgot password.
   - `activateMyInvites`, then workspace/permission resolution.
   - Access-pending and web-handoff screens.
   - Remove sign-up and Google.
   - Biometric unlock.
   - Keep `STUB_PASSWORD` and the dev OTP accounts out of release builds.
7. **Observability.** Sentry and an error boundary. Remove `debug-session-log.ts`, `scripts/debug-ingest-proxy.cjs` and `debug-*.log`.

### Phase B: Backend

Follow the §6 deploy order. For each batch: migration, RLS tests, typegen, then a Supabase branch for mobile QA.

### Phase 1: Design system and shell

- Tokens, `GlassSurface` and the primitives.
- NativeTabs shells for all 5 role groups, with per-tab Stacks.
- Header, the Profile & Settings sheet, the Notifications inbox (unread, delete-on-read, realtime, deep links), the workspace switcher and the admin property switcher.
- The 5 reference screens, with a device review checkpoint.

### Phase 2: Student

1. Agreement gate (B4), then the KYC gate and upload (B9, document picker and image manipulator, 5 MB limit, type rules).
2. Home.
3. Gate pass: native pickers, detail timeline, cancel, rotating QR, curfew rules.
4. Fees: filters, details, pay (V17), on-device receipts.
5. Refunds (after B20).
6. Leave and the monthly attendance report.
7. Mess: today, week, history, rating window.
8. Complaints: up to 3 photos with rollback (B10), filters, detail with chat, reopen within 48 h, rating, categories and help, room-change category.
9. Notices (category and priority).
10. Profile (tabs, all fields, avatar, pincode).
11. Change password, give notice, per-module permissions.

### Phase 3: Warden (shared staff modules)

1. Brief: KPIs, "unmarked = present", overdue out-passes.
2. Students list: status filter, paging, search, move-out notices queue.
3. Student detail: tabs, guardian, verify/reject/restore, edit (B11), link account (B5), and the permission-gated dues, record cash (B12) and give notice.
4. KYC approvals.
5. Attendance.
6. Leave review.
7. Complaints: IN_PROGRESS, or RESOLVED with a summary; tab counts; photo viewer.
8. Gate: approvals (B2), scan (B3), visitors, live feed.
9. Mess.
10. Notices composer (B7).
11. Parent chats inbox (B8).
12. Staff roster, reports via RPCs, vacancy (gated), activity, profile.

### Phase 4: Hostel Admin and Accountant

1. **Admin dashboard:** KPIs, attention list, plan-expiry banner, occupancy visual.
2. **Approvals hub:**
   - KYC.
   - Refunds through `fn_approve_refund`. Maker-checker is enforced server-side (initiator ≠ approver); the reason is mandatory after B21.
   - Leave.
   - Swipe actions and nav-badge counts.
3. **Complaints:** triage, assign (B22), reopen override, photos.
4. **Operations tab** (mounts the warden modules).
5. **Finance (read-only):** KPIs, dues, payments, Revenue & Collections ("collections only"), plus record cash.
6. **Reports, property overview / vacancy, staff on duty** (RLS `property_staff`), support replies (B18).
7. **Accountant portal:**
   - Dashboard, Students (finance-focused fields), Payments, Invoices, Refunds.
   - Deposit ledger, reports and fee plans, read-only.

### Phase 5: Parent

1. Linked children via `fn_parent_linked_children`, with a persisted child switcher.
2. Home: live in/out card (realtime `gate_events`), tiles, notices, quick actions.
3. Attendance and gate activity.
4. Gate pass timeline (read-only).
5. Fees: pay (V17), history, receipts.
6. Complaints: raise with photos (B14) and track.
7. Chat (B8).
8. Leave visibility (B15).
9. Emergency contact (B15).
10. Profile and permission view.

### Phase 6: Push (B16)

- A permission priming screen.
- Register the token on login; unregister on logout or workspace switch.
- Foreground and background handlers, and deep-link routing.
- Android channels: Gate, Fees, Complaints, Notices, Chat.
- Push follows every `notifications` row, so the role mapping comes from the B1 triggers plus the existing enqueue sites:
  - **Student:** pass decision, fee due, complaint update, notice.
  - **Warden/Admin:** new pass, new complaint, late return, KYC submitted, refund pending.
  - **Parent:** child out/in/late, fee due, chat, notice.
- Prerequisites: an FCM project and an APNs key.

### Phase 7: QA and release

- **Device matrix:** iOS 26, iOS 17/18, Android 10–15; light and dark; English only (D-EN); small screens; large fonts.
- **Tests:** RLS negative tests, Razorpay test and live smoke tests, and simulation mode confirmed off in production.
- **Play:** internal testing → closed → production.
- **App Store:** TestFlight → review, with demo accounts, privacy labels and the account-deletion link.
  - iPhone-only for v2 (`ios.supportsTablet: false`): no iPad screenshots; native iPad layout is deferred. Decide before the first submission, because Apple does not allow removing iPad support once shipped.
  - Create the App Store Connect app record for `com.hostylia.mobile` (or let an interactive `eas submit -p ios --profile production` create it), then set `submit.production.ios.ascAppId` in eas.json to its numeric Apple ID (optionally `appleTeamId` too). Never commit a non-numeric placeholder: it makes every submit fail.
- **Device matrix additions:**
  - ~~Hindi permission prompts on an iPhone set to Hindi~~: not applicable (D-EN, 2026-12-08; permission prompts are English only).
  - iPad in iPhone-compatibility mode: a quick launch-and-login check (App Review may run it on iPad).
  - Android 10/11/12+: the Terms, Privacy and Account-deletion links and the password-reset email link open in the browser, never in the app (`adb shell pm get-app-links com.hostylia.mobile` lists no verified hostylia.com domain); "Email support" opens a mail app or shows the address.
- **Superseded 2026-12-17: Easebuzz replaced Razorpay.** Do not follow the runbook below; the Razorpay functions and secrets are deleted. The gateway has been live (`EASEBUZZ_ENV=prod`) since that day. The live check is `docs/qa/V2-QA-MATRIX.md` §4.
- **Razorpay cutover runbook** (historical; the key comes from the `razorpay-create-order` Edge secret `RAZORPAY_KEY_ID`, not from the app; `EXPO_PUBLIC_RAZORPAY_KEY_ID` has no effect):
  - **Status (checked 2026-12-08, read-only SELECT):** production project `umznrrdqduynifpatslb` has used `rzp_live_` keys since 2026-09-16 (8 `payment_orders` idempotency keys end `:live`, the first on 2026-09-16, the last on 2026-11-25; none end `:test`). Steps 1–2 below are already past for this project. Never switch the shared production project back to test keys: the live web app uses the same secrets.
  1. ~~Test smoke with `rzp_test_` secrets on this project~~ (not possible without moving the live web app to test keys). Pick one:
     - (a) Run the test-mode smoke (pay, webhook capture, receipt, a duplicate webhook is a no-op) against a separate staging Supabase project that has `rzp_test_` secrets and its own test webhook, and point a preview build at it through `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the EAS preview environment; or
     - (b) drop the test smoke and rely on step 3 alone, checking webhook capture, the receipt and the duplicate-webhook no-op on that live payment.
  2. ~~Switch `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` to their live values together, and create the webhook in the live Razorpay dashboard.~~ Done before 2026-09-16 (the three secrets must always change together).
  3. Live smoke with a minimum amount (for example a ₹1 invoice on a demo account), then refund it from the Razorpay dashboard (in-app refund payout is deferred). Check the webhook capture, the receipt and that a duplicate webhook is a no-op.
  4. **Today, web and every mobile build (development, preview, production) charge real money.** Internal testers must not run pay flows casually; device QA uses only minimum-amount invoices on demo accounts.
  5. Simulation mode off in production (D11) before release: check every tenant's `payment_simulation_mode` (plan default and `tenant_feature_overrides`, as resolved by `fn_effective_feature`). On 2026-12-08 one tenant override was enabled (created 2026-11-25) and `payments` held 3 `provider='simulated'` CAPTURED rows, the latest on 2026-12-02. Owner action: disable it before release.
  - Longer term (outside v2): a separate staging Supabase project with test keys for preview builds.

---

## 8. Risks

- **NativeTabs is `unstable-`.**
  - Pin versions.
  - Fallback: a JS tab bar built on `GlassSurface`.
  - The Android bar is capped at 5 items.
- **Liquid Glass needs an iOS 26 SDK build** (Xcode 26 image on EAS). Older iOS gets the blur fallback.
- **`react-native-razorpay` uses the legacy bridge.** It is unverified on RN 0.86; the Phase-0 spike decides.
- **The dev client is now required**, not Expo Go.
- **The web repo is synced with Lovable.** Add new migrations only and never force-push. B1, B13, B20 and B21 change shared behaviour, so each is regression-checked against the web flows before deploy.
- ~~**Accountant tenant-wide student reads (S3) remain.**~~ Fixed by B25 (`20261208092200`, D-S3): finance identity RPCs plus narrowed `students` / `guardians` / `student_guardians` RLS; web and mobile finance screens moved onto them. Remaining: the tenant-wide `student_guardians` link read by STUDENT / PARENT roles (contract §6).

**Answered during verification:**
- The notices insert policy allows `SCHEDULED`.
- `gate_events`, `gate_passes`, `notifications`, `messages`, `conversations`, `notices`, `attendance`, `complaints`, `invoices` and `students` are all in the `supabase_realtime` publication.
- `generate-receipt` accepts students and guardians. It is not idempotent and re-sends notifications, so mobile never calls it.

## 9. Out of scope for v2 (stays on web)

- **Setup:** property wizard, structure builder, CSV import, fee plans (edit), staff invites and the permission matrix, settings and billing, Super Admin tools.
- **Student records:** add a single student (admission form), one-off charges, archive and purge.
- **Allocations:** allocation, bed swap, move-out wizard.
- **Money:**
  - Invoice issue and void.
  - Refund **initiation by staff**.
  - Refund **processing and payout** after approval (`razorpay-refund`, manual payout). Approved refunds are completed on web.
  - Warden finance workspace pages beyond the per-student read-only dues.
  - Deposit ledger edits.
- **Complaints:** creating a complaint on a student's behalf, creating complaint categories.
- **Excluded by design:** in-app sign-up, Google sign-in, offline writes, product analytics, parent gate-pass approval, parent mess menu.
