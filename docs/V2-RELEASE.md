# Hostylia v2 release runbook (owner)

Written 2026-12-08 at the end of V2-PLAN Phase 7. Follow it top to bottom. Every fact below was checked
against the two working trees and, read-only, against the live project `umznrrdqduynifpatslb` on
2026-12-08. Anything that could not be checked is marked **OWNER TODO**.

**RELEASED 2026-12-09:** web merged into `main` (`67c1ac7`) and live on Vercel; 13 Edge Functions deployed (`razorpay-refund` not); all 38 migrations applied to `umznrrdqduynifpatslb` after a rolled-back rehearsal; §2.2 checks all matched. Open: `RAZORPAY_WEBHOOK_SECRET` unset (webhook 503), `DEV_TEST_PHONES` still set, `types.ts` not regenerated (17 tsc errors with fresh types), SQL suite never executed, store builds not started. Details: web `docs/MEMORY.md`.

**Updated 2026-12-09** for the production-readiness batch: migrations 30–36 (`20261208092800` …
`20261209090100`), the Edge Function changes of the same audit, the Warden cash-collection toggle (owner
decision 2026-12-09) and §8.4. That batch exists only in the two working trees: it is **not committed, not
applied to any database, not deployed**, and its SQL tests were parse-checked only (never executed). Nothing
in it was checked in a browser or on a device. Live facts quoted for 2026-12-09 come from read-only SELECTs.

**Updated again 2026-12-09** for the UI batch: migrations 37–38 (`20261209090200_reallocate_bed`, BED1, and
`20261209090300_gate_pass_manual_code`, GPM1), the `gate-scan` manual-code path, and the mobile changes (student
gate pass shows the pass number + manual code; warden manual entry by pass number + code; the warden Staff
roster is removed, owner decision 2026-12-09). Same status: not committed, not applied, not deployed, SQL
parse-checked only.

**Superseded for payments, 2026-12-17:** Easebuzz replaced Razorpay on production. This file stays a record of the
2026-12-09 release, so its `razorpay-*` functions, `RAZORPAY_*` secrets, blockers R4 / R5 and rollback notes no
longer apply: they are deleted. What runs today is in the note at the top of §3. Any mobile build older than commit
`35d1305` cannot take a payment, so a new native build is required (§6).

Related documents (do not duplicate them, follow the links):

| Topic | Document |
|---|---|
| Plan, decisions, Phase 7 scope | `docs/V2-PLAN.md` (§2 decisions, §6 backend items, §7 Phase 7) |
| Backend contract, deploy rules, open points | `docs/V2-BACKEND-CONTRACT.md` (§0.1, §5, §6) |
| Push prerequisites and device checks | `docs/PUSH-SETUP.md` |
| Sentry | `docs/OBSERVABILITY.md` |
| QA matrix, Easebuzz live check, RLS test run | `docs/qa/V2-QA-MATRIX.md` |
| App Store / Play submission | `docs/STORE-PREP.md` |
| Owner checklists (user-owned, not edited here) | `docs/ANDROID-LAUNCH-CHECKLIST.md`, `docs/DEVICE-QA-CHECKLIST.md`, `docs/PLAY-CONSOLE-SETUP.md`, `docs/DESIGN-REVIEW.md` |
| Ledgers | mobile `docs/MEMORY.md`, web `docs/MEMORY.md` |

---

## 0. Release blockers found while writing this runbook

Fix or accept each before the store builds. Steps 1 to 8 assume they are handled.

| # | Blocker | Evidence | Recommendation |
|---|---|---|---|
| R1 | **`app.hostylia.com` does not resolve.** Every web hand-off in the app uses it: forgot password (`redirectTo`), "Apply to a hostel", every "Continue on web" (Super Admin, agreement, KYC, Tier C screens). | `src/lib/web-app.ts` sets `WEB_APP_ORIGIN = "https://app.hostylia.com"`. On 2026-12-08 `nslookup app.hostylia.com` returned "Non-existent domain", and `https://www.hostylia.com/reset-password` returned 200. The web Auth allow-list (`supabase/config.toml` `additional_redirect_urls`) has `hostylia.com/**`, `www.hostylia.com/**`, the Vercel host and localhost, but not `app.hostylia.com`. A `redirectTo` that is not allowed falls back to `site_url`. | **Done in code (option b), 2026-12-08 completeness pass:** `WEB_APP_ORIGIN = "https://www.hostylia.com"` (the Auth `site_url`, already on the redirect allow-list; `/signup`, `/login`, `/reset-password`, `/student/fees`, `/account-deletion` all answered 200, and `app.hostylia.com` still had no DNS record). The Super Admin hand-off button now reads "Open hostylia.com". Ships with the next store build (OTA is off). **Owner:** re-test forgot password (the email link must land on `www…/reset-password`) and every hand-off on a device (QA matrix J2, J13, J15). If you later want `app.hostylia.com`, add DNS **and** `https://app.hostylia.com/**` to the Auth redirect URLs first, then change the constant in `src/lib/web-app.ts`. |
| R2 | **The mobile half of two web fixes is not done.** | QA deferred items (MEMORY, Phase 7 QA fixes): (1) REL-1 copy: `fees.simulated.prodTitle` / `prodBody` in `en.json`. (2) SEC-1: `ACCOUNT_AMBIGUOUS` is not mapped in `src/features/staff/students/mutations.ts`, and the `ACCOUNT_NOT_FOUND` copy does not ask the student to verify their phone or email. (3) New: `src/features/fees/checkout.ts` maps **every** `409` from `razorpay-create-order` to `"paid"`. That includes the new REL-1 refusal "Payment simulation is not allowed with live Razorpay keys.", so the user would see "already paid". | **Done, 2026-12-08 completeness pass.** (1) `fees.simulated.prodTitle` / `prodBody` now say "Recorded as a test payment" and that no money was charged. (2) `ACCOUNT_AMBIGUOUS` and `MEMBERSHIP_BLOCKED` are mapped (the link sheet then offers Continue on web), and `ACCOUNT_NOT_FOUND` asks the student to sign in once and verify their phone or email. (3) `checkout.ts`: a 409 "not allowed with live Razorpay keys" → "Online payment is not available right now"; a 409 "already has a simulated payment" → "paid"; any other 409 → generic. `check-i18n-keys` and `tsc` pass. |
| R3 | **Apple account deletion (Guideline 5.1.1(v)).** Phone OTP sign-in with an unknown number creates an Auth user (`send-phone-otp` uses the default `shouldCreateUser`, and `[auth.sms] enable_signup = true`). Apple therefore sees in-app account creation. In the app, "Delete account" opens an Alert offering "Open web form" or "Email support". `https://hostylia.com/account-deletion` is an information page with **no form**: it tells the user to email `team@hostylia.com`. No `privacy_requests` table exists in the live DB. | `src/components/LegalLinks.tsx` `useAccountDeletionPrompt`; web `src/routes/account-deletion.tsx`; read-only check `to_regclass('public.privacy_requests')` = null. | **Minimum done, 2026-12-08 completeness pass:** the Alert button now reads "How to delete" (not "Open web form") and the body says to email support or read how deletion works; web `/account-deletion` now names the app on Android **and iPhone / iPad** and describes the real in-app path (Profile & Settings → Delete account → pre-filled email). **Still OWNER DECISION:** a real request flow (`privacy_requests` table + authenticated Edge Function, or a signed-in web form). Without it, an email-only deletion risks an Apple 5.1.1(v) rejection. See `docs/STORE-PREP.md` §1.5. |
| R4 | **`razorpay-refund` is not deployed.** Web refund processing calls it (`src/lib/finance.functions.ts:565`), but it is not in the live function list (2026-12-08). This is pre-existing and not part of v2, but it affects the refund steps in the QA matrix. | `list_edge_functions` (read-only). The function is committed on `main` (`b68b5fd`). | Deploy it with the other functions (§3), or confirm that approved refunds are paid out manually (see V2-PLAN §9, "Refund processing and payout"). |
| R5 | `docs/ANDROID-LAUNCH-CHECKLIST.md` (user-owned) still describes TEST Razorpay keys, `EXPO_PUBLIC_RAZORPAY_KEY_ID` and https App Links. | Lines 5, 10, 92, 104, 181 and §14 (MEMORY, Phase 7). | Owner edits it. The facts: production is LIVE since 2026-09-16; the app reads the key from the server; there are no App Links (`app.config.ts` comment). |

Corrected fact (2026-12-08, read-only SELECTs): **simulation mode is already off for every tenant.** The single
`tenant_feature_overrides` row for `payment_simulation_mode` has `enabled = true`, but its `expires_at` is
2026-12-02 10:32 UTC. `fn_effective_feature` ignores expired overrides. `plan_features` has no enabled
`payment_simulation_mode`, and `fn_effective_feature(tenant, 'payment_simulation_mode')` returns
`enabled = false` for all 12 tenants. The 3 `provider = 'simulated'` payments (the last on 2026-12-02 09:13
UTC) predate the expiry. Recommendation: delete or disable that expired row anyway, so that nobody
"extends" it by mistake. Proof query: `docs/qa/V2-QA-MATRIX.md` §6.

---

## 1. Review and commit both branches

**Rule for both repos:** never commit `.env*`, `docs/TEST-ACCOUNTS.local.md`, `google-services.json`, `*.p8`,
`*.jks`, AABs or any file holding a key. All of these are git-ignored today; check `git status --ignored`
before each commit. Do not commit `.claude/settings.local.json`.

### 1.1 Web: `hostylia-residence-hub`, branch `feat/mobile-v2-backend`

State on 2026-12-08: the branch points at the same commit as `main` (`23fee04`). **All v2 work is uncommitted**
(75 tracked files changed, plus the new files below). No upstream branch exists yet.

| Area | Files |
|---|---|
| Migrations (new, 38) | `supabase/migrations/20261208090000_…` through `20261209090300_…` (list and order in §2). Files 1–29 are the v2 backend (B0 … BWR6); files 30–36 are the 2026-12-09 production-readiness batch: `092800_security_hardening`, `092900_rls_performance`, `093000_notifications_broadcast` (RT1), `093100_web_query_rpcs` (WQ1), `093200_edge_support`, `20261209090000_complaints_immutable_auto_priority` (CMP1), `20261209090100_staff_permission_catalog` (PRM1 + Warden cash toggle). Files 37–38 are the 2026-12-09 UI batch: `20261209090200_reallocate_bed` (BED1) and `20261209090300_gate_pass_manual_code` (GPM1). `092600` and `092700` were also edited in place by that batch (policy bodies, nested-call rewrite, PUBLIC revoke). |
| Edge Functions (new) | `accept-agreement`, `gate-scan`, `open-parent-chat`, `post-login-link`, `publish-notice`, `push-dispatch`, `record-cash-payment`, `send-phone-otp`; shared `_shared/http.ts` (now also `fetchWithTimeout`, `isMissingRpc`, `retryAfterSeconds`), `_shared/receipt.ts`. `push-dispatch` (2026-12-09): concurrent paced Expo waves, several claim rounds per run, gate pushes claimed first. |
| Edge Functions (changed) | `generate-receipt` (B12 access + shared receipt; 2026-12-09: rate limits `receipt:` 120 / 10 min and `receipt-self:` 20 / 10 min, students and parents get the stored receipt, only staff regenerate and re-notify; the cash-collection fallback now admits only the staff member who **recorded** that payment), `razorpay-create-order` (B17 guardian lookup, REL-1 live-key refusal; 2026-12-09: refuses paid / void / deleted invoices, 10 s Razorpay timeout, recovers from an idempotency-key clash instead of a 500), `razorpay-webhook` (2026-12-09, **changed, redeploy**: every DB result checked so Razorpay retries on error, capture recorded through `fn_record_gateway_payment` with a checked JS fallback while it is missing, dedupe key `<payment_id>:<event_type>` for payment events (`refund:<refund_id>:<event_type>` for refunds), unhandled event types stored as SKIPPED), `razorpay-refund` (2026-12-09: generic error text), `send-notification` (D-EN locale `en`; 2026-12-09: `drain_outbox` mode with per-channel pacing, 10 s provider timeouts, FAILED rows reclaimed at most 5 attempts, 429 honours Retry-After), `send-sms-hook` (B6 `otp-hook:` rate limit; 2026-12-09: country allow-list, 15 OTPs per number per day, 4 s MSG91 timeout, `DEV_TEST_PHONES` only when MSG91 is not configured), `_shared/msg91.ts` (`expected_in_at` alias; timeouts). All function imports moved from `esm.sh` to pinned `npm:` specifiers (`@supabase/supabase-js@2.112.2`, `standardwebhooks@1.0.0`). |
| Config | `supabase/config.toml` (`verify_jwt` for `send-phone-otp`, `publish-notice`, `open-parent-chat`, `push-dispatch`; unchanged by the 2026-12-09 batch), `.gitignore` (`/deno.lock`). No `deno.lock` is committed (§8.4). New **optional** Edge Function secrets (names and defaults in §3): `SMS_ALLOWED_COUNTRY_CODES`, `NOTIFY_EMAIL_PER_SECOND`, `NOTIFY_SMS_PER_SECOND`, `NOTIFY_WHATSAPP_PER_SECOND`. |
| SQL tests | `supabase/tests/rls_tests.sql` (sections B0 … B25, Collab review fixes, Phase 7 QA fixes; 2026-12-09 adds the 092700 follow-ups (SEC-A), the 092800 sections, C1–C10 (093200), D1 / RT1, D2 / WQ1, PRM1 incl. the PRM-CASH blocks, RLS-PERF-1 … 4 and CMP1, with the B22 and HLP fixtures patched; the UI batch adds BED1 and GPM1), `supabase/tests/gate_pass_request_notification_tests.sql`. **Never executed** (§4.1). |
| Web server code | `src/lib/*.functions.ts` (admin-staff, auth-otp, finance, messaging, notice, notice-audience, operations, parent-link, post-login, property-complaints, reports, student), helpers `src/lib/{activate-invites,backend-capabilities,idempotency,notification-preferences,post-login-link,staff-directory,student-finance-directory,verified-account-match}.ts`, `property-*.ts`, `students-access.ts`, `finance-pdf.ts`, `dashboard-nav.ts`, `schemas/{finance,staff-search,notification-preferences}.ts` |
| Web UI | finance dialogs and panels (B12 intent keys, B21 reason, B24 refund idempotency, B25 labels), complaints (`ComplaintPhotoGallery` B14), gate (`GateRejectReasonDialog`, new route `admin.gate.tsx`), `NotificationBell` routing, `NotificationPreferencesCard` (B23), `GuardianLinkReviewCard` (D-TAKEOVER), the accountant Students list (B25), profile screens |
| i18n (D-EN) | `src/i18n/hi.json` deleted, `src/i18n/index.ts`, `en.json`; marketing copy (`WhyChooseHostylia.tsx`, `platform.tsx`, `ai-suite.tsx`) |
| Web, 2026-12-09 batch | RT1 bell (`src/lib/notifications.ts`, `src/schemas/notification-broadcast.ts`), filtered and coalesced realtime (`src/lib/realtime-coalesce.ts`, `complaint.ts`, `student-realtime.ts`, `ops.ts`), `ImpersonationBanner` on TanStack Query, WQ1 callers with fallbacks (`chat-thread.ts`, `paged-read.ts`, `backend-capability-state.ts`, attendance, collections, KYC queue), CMP1 (complaint edit UI and priority pickers removed), PRM1 staff catalog and Cash collection toggle (`src/schemas/staff-permissions.ts`, `StaffFormDialog`, finance dialogs, `warden.invoices.tsx`). CMP1 and PRM1 UI rules are **not** capability-gated on web (see §2.0 step 3). |
| Generated | `src/routeTree.gen.ts` (regenerated by the router generator for `/admin/gate`; never hand-edited) |
| Docs | `CLAUDE.md`, `docs/{MEMORY,ARCHITECTURE,DESIGN,PHASES,PRD,RULES,ADMIN-DASHBOARD-UI-PROMPT}.md` |

Lint baseline: the `any` error in `admin-staff.functions.ts` and the prettier error in `parent-link.functions.ts`
existed at HEAD. The B24 step fixed both in the working tree. Web `tsc` shows 15 pre-existing errors, all caused
by the stale generated `types.ts`; regenerating the types (§4) should clear them. (2026-12-09 runs of the batch
agents: 14 errors, 12 in `finance.functions.ts` and 2 in `guardian.functions.ts`; the `admin-staff.functions.ts`
one is gone.)

**How to commit.**
1. Review the diff with `git diff` and read each new migration.
2. Commit on `feat/mobile-v2-backend` in logical commits. Suggested split:
   - `feat(db): mobile v2 backend migrations B0–B25`;
   - `feat(db): production hardening, rls performance, RT1, WQ1, CMP1, PRM1` (files 30–36);
   - `feat(db): bed re-allocation and gate pass manual code (BED1, GPM1)` (files 37–38);
   - `feat(edge): mobile v2 edge functions`;
   - `fix(edge): webhook retry safety, notification outbox, timeouts, sms limits`;
   - `feat(web): move web onto shared v2 paths`;
   - `feat(i18n): english only (D-EN)`;
   - `test(rls): v2 sections`;
   - `docs: v2 ledger`.
3. Push the branch, open a PR into `main`, and merge with a merge (or squash) commit.

**Lovable sync.** The web repo is scaffolded and synced by Lovable from GitHub. The owner is the one who
syncs: merging the PR into the connected branch (`main`) is what Lovable picks up. Do not edit in Lovable while
the PR is open.

**Never force-push, rebase or amend commits that are already pushed** on the connected branch. Lovable keeps
its own copy of the history. Rewriting history desyncs the Lovable project and can drop edits made in Lovable.

**OWNER TODO:** confirm how production web is deployed. `vercel.json` and the Vercel host in the Auth redirect
list suggest Vercel builds from `main`. If so, **merging the PR is the web publish moment**, and it has to fit
the order in §2.0.

### 1.2 Mobile: `hostylia-mobile`, branch `v2`

State on 2026-12-08: `v2` points at the same commit as `master` (`89b32e1`). All v2 work is uncommitted
(186 status entries). There is no upstream for `v2`. This repo is **not** Lovable-synced (decision M2).

| Area | What changed |
|---|---|
| Routes (`app/`) | Removed the legacy `(parent)`, `(student)`, `(warden)` groups and `login`, `otp`, `signup`, `unsupported-role`. New: `(auth)/` (login, otp, access-pending, web-handoff), `student/`, `warden/`, `admin/`, `accountant/`, `parent/`, `notifications`, `notification-settings`, `change-password`, `push-priming`. Changed: `_layout.tsx`, `index.tsx`, `+not-found.tsx`. |
| Features (`src/features/`, new) | auth, shell, student, staff (warden + admin operations), finance (admin + accountant), parent, push, notifications, complaints, fees, profile |
| Design system | `src/design/` (new), `src/theme/` tokens, `global.css` |
| Data layer | `src/lib/db.types.ts` (generated 2026-12-07), `db.pending.ts` (v2 wrappers), `backend-capabilities.ts`, `supabase.ts`, `errors.ts`, `shell-navigation.ts`, `format.ts`, `property-time.ts`, `storage-upload.ts`, `sentry*.ts`; legacy libs removed |
| i18n (D-EN) | `src/i18n/en.json` only; `hi.json` and `locales/hi.json` removed |
| Native config | `app.json` replaced by `app.config.ts`; `eas.json`; `plugins/with-upi-queries.js`; `assets/` (notification icon); `metro.config.js` (Sentry); `package.json` and `bun.lock` (Expo SDK 57, `expo-localization` removed); `tsconfig.json`; `patches/` |
| Firebase | `.firebaserc`, `firebase.json` (no secrets; `google-services.json` is git-ignored) |
| Scripts | new `check-theme-tokens.mjs`, `check-i18n-keys.mjs`, `check-notification-icon.mjs`; removed `debug-ingest-proxy.cjs` |
| Docs | `V2-PLAN.md`, `V2-BACKEND-CONTRACT.md`, `PUSH-SETUP.md`, `OBSERVABILITY.md`, `ARCHITECTURE.md`, `PRODUCT.md`, `RULES.md`, `MEMORY.md`, this file, `STORE-PREP.md`, `qa/V2-QA-MATRIX.md` |
| User-owned (owner decides) | `docs/ANDROID-LAUNCH-CHECKLIST.md` (modified), `docs/DEVICE-QA-CHECKLIST.md`, `docs/PLAY-CONSOLE-SETUP.md`, `docs/DESIGN-REVIEW.md`, `scripts/backup-android-signing.ps1` (check that it contains no keystore password before committing), `hostylia-mobile.code-workspace` (personal, usually not committed), `.gitignore` (modified) |
| Removed debris | `.cursor/debug-740074.log`, `debug-740074.log` |

Before committing, run (bun is not on PATH, so use node):

```sh
node node_modules/typescript/bin/tsc --noEmit -p .
node scripts/check-theme-tokens.mjs
node scripts/check-i18n-keys.mjs
node scripts/check-notification-icon.mjs
```

Commit on `v2` (suggested: `feat(app): mobile v2 portals`, `chore(config): expo sdk 57 config + eas`,
`docs: v2 plan, contract and release`). Push `v2` and open a PR into `master`.

---

## 2. Apply the migrations (web repo, project `umznrrdqduynifpatslb`)

Live state (2026-12-08, re-checked read-only 2026-12-09): the last applied migration is `20261206100000`. None
of the 38 v2 files is applied, `backend_capabilities` does not exist and there is no `private` schema. Vault
holds `INTERNAL_FUNCTION_SECRET`. `pg_cron`, `pg_net`, `pgcrypto` and `supabase_vault` are installed. Nine
cron jobs exist (none of the v2 ones).

### 2.0 Release-day order (web, functions, database)

Some web paths and functions depend on each other:
- Web gate scan (B3) and cash payment (B12) switch to the new Edge Functions once their capability rows
  exist. The functions therefore have to be deployed **before** the migrations publish those rows.
- Web `confirmStudentAdmission` calls `fn_match_verified_account` (092400) and has no fallback.
- Web `updateStudentDetails` (guardian save) and `confirmStudentAdmission` call `fn_staff_upsert_guardian`
  (092600) and have no fallback.
- Migration 092500 needs the new web `sendPhoneOtp` first.
- The B6 `send-sms-hook` needs 092500 first.
- 2026-12-09 batch, checked in code: the new `razorpay-webhook` works **before** 093200. It calls
  `fn_record_gateway_payment` and, when PostgREST answers `PGRST202` / `42883` (`isMissingRpc` in
  `_shared/http.ts`), runs its checked JS fallback. The new `send-notification` accepts the old direct calls
  and the new `{action: 'drain_outbox'}` call; the `notify-dispatch` cron (created by 093200) calls only
  `send-notification` (`fn_invoke_notify_dispatch` posts to `/functions/v1/send-notification`, and skips the
  call while a drain is still running). So the rule "functions before migrations" still holds.
- RT1, WQ1: the new web build falls back while the capability row (RT1) or the RPC (WQ1, `PGRST202` /
  `42883`) is missing. **CMP1 and PRM1 are not capability-gated on web:** the new build hides complaint
  editing and priority pickers, and shows Wardens only the operational pages plus Cash collection, as soon
  as it is published.

So:

1. **Pre-flight.**
   - Take a backup: Point-in-Time Recovery, or a `supabase db dump` of schema and data.
   - Save the current definition of every function or policy the batch replaces. Example:
     `select pg_get_functiondef('public.fn_approve_refund'::regproc);`. Repeat for `is_hostel_admin`,
     `warden_can_write_scope`, `fn_publish_scheduled_notices`, `fn_send_fee_reminders`,
     `fn_notify_wardens_gate_pass_request`, `fn_complaints_guard_self_update`,
     `fn_guardians_guard_self_update`, `fn_aging_invoices`, `fn_add_student_charge`, the
     `fn_notify_*` complaint, leave, move-out and refund functions, `fn_complaint_auto_assign` and
     `fn_complaint_validate_assignee`.
   - For policies: `select * from pg_policies where tablename in ('notices','students','guardians','student_guardians','role_assignments','tenant_memberships','support_ticket_messages');`.
   - 2026-12-09 batch: also save `swap_allocation_bed`, `fn_retry_failed_notifications`,
     `advance_allocation_after_signing`, `fn_provision_tenant`, `fn_dispatch_notification`,
     `fn_retry_notification`, `fn_complaint_set_sla_due`, `activate_allocation` (and its ACL:
     `select proacl from pg_proc where proname = 'activate_allocation';`). 092900 rewrites **every** policy in
     `public` and `storage`, so save them all: `select * from pg_policies where schemaname in ('public','storage');`.
   - Save the Warden and Accountant permission bags PRM1 normalises:
     `select id, user_id, role, permissions from public.role_assignments where role in ('WARDEN','ACCOUNTANT') and permissions <> '{}';`.
   - This is your rollback material (§7).
2. Set the optional new secrets first if you want non-default values (§3: `SMS_ALLOWED_COUNTRY_CODES`,
   `NOTIFY_EMAIL_PER_SECOND`, `NOTIFY_SMS_PER_SECOND`, `NOTIFY_WHATSAPP_PER_SECOND`), so `send-notification`
   and `send-sms-hook` start with them. Then deploy the Edge Functions **except** `send-sms-hook` (§3),
   including the changed `razorpay-webhook`, `razorpay-create-order`, `send-notification`, `push-dispatch` and
   `generate-receipt`. Nothing calls the new ones before the capabilities exist (mobile v2 is not released).
3. Merge the web PR, which publishes the web change. Every web path falls back while its capability is missing.
   - **Exception:** two staff actions error until step 4. "Confirm & link account" needs 092400. Saving a
     student's guardian (Edit student) needs 092600. Tell admins and wardens not to do either during
     the window, or run step 4 right after.
   - **CMP1 / PRM1 window (2026-12-09 batch):** the new web UI already treats complaints as read-only and
     applies the staff catalog. Until 20261209090000 runs, a complaint raised on web gets the old default
     priority (the client no longer sends one). Until 20261209090100 runs, the database still honours the old
     permission bags. Do not edit staff permissions in this window; run step 4 right after step 3.
4. `supabase db push` (from the web repo, linked to the project). It applies all 38 files in timestamp order,
   which satisfies every rule in contract §0.1 and the order notes of the 2026-12-09 files. Each file runs in
   its own transaction; a failing file stops the push and leaves the earlier ones applied.
   - Run it in a **quiet window**: 092900 sets `lock_timeout = 15s` and takes ACCESS EXCLUSIVE locks while it
     alters every policy. If it aborts on a lock timeout it rolls back by itself; run `supabase db push` again
     (the file is idempotent; 093000 … 090100 follow).
   - 092900 raises and rolls back if a live policy or helper body has drifted from the text it was written
     against (090100 only checks that the 092700 helpers exist). Do not force it; read the file header and
     re-derive.
5. Deploy `send-sms-hook` (it needs 092500).
6. Run the verification queries (§2.2) and the smoke checks in `docs/qa/V2-QA-MATRIX.md`.
7. Tell staff about the 2026-12-09 behaviour changes (§2.1 rows 30–36): complaints are read-only after they
   are raised and priority is automatic; Accountants keep only finance keys; the three live Wardens with every
   finance key keep only Cash collection (View dues + Collect).

### 2.1 Per migration: what changes for the LIVE web app, and how to verify it

Order is timestamp order. B0 (`090000`) first, S4 (`090050`) next. "Cap" is the `backend_capabilities` key
the file writes. Behaviour changes the owner must accept are in **bold**.

| # | File (`20261208…`) | Item, cap | What changes for the live web app | Verify (read-only) |
|---|---|---|---|---|
| 1 | `090000_backend_capabilities` | B0, `B0` | New table read by anon and authenticated. No behaviour change. **Must be first:** every later file inserts into it. | `select key from backend_capabilities;` |
| 2 | `090050_s4_activate_invites_lockdown` | S4, `S4` | **Drops the "self activate" UPDATE policies on `role_assignments` and `tenant_memberships`; this closes the critical self-escalation hole (contract §3).** Invites activate only through `fn_activate_my_invites()`. The new web code calls it; an **old** web build would update 0 rows, so invited staff would not be activated. `is_hostel_admin` / `warden_can_write_scope` also ignore revoked rows (no live result change). | `select policyname from pg_policies where policyname like 'self activate%';` → 0 rows |
| 3 | `090100_refund_payment_ownership_guard` | B20, `B20` | **Refund rows must match their payment's tenant, property and student (S1).** Web staff refunds copy ids from the payment, so they are unaffected. Live data had 0 mismatches. | `select tgname from pg_trigger where tgname = 'trg_refund_0_guard_ownership';` |
| 4 | `090200_notices_audience_rls` | B13, `B13` | **Students see only ALL / STUDENTS notices (and CUSTOM notices addressed to them) for their own property. Parents see only ALL / PARENTS. Students and parents on web will see fewer notices (S2).** Staff unchanged. | `select policyname from pg_policies where tablename = 'notices' order by 1;` → no `notices read published in tenant`; has `… staff`, `… student` |
| 5 | `090300_gate_kyc_notification_triggers` | B1, `B1` | **Gate in-app rows now come from triggers. Parents are told only when both portal switches and `can_view_gate_events` are on (stricter than before). Approve / reject now notifies the student and guardians in-app (new). Staff get a new `KYC_SUBMITTED` row (at most one per 10 minutes per batch).** Once `B1` exists, web stops writing its own gate rows (no duplicates). SMS paths unchanged. | `select tgname from pg_trigger where tgname in ('trg_gate_passes_notify_decision','trg_gate_events_notify','trg_documents_notify_kyc_submitted');` → 3 |
| 6 | `090400_fn_decide_gate_pass` | B2, `B2` | **Web decide moves to the RPC: row lock, an approval row, and reject needs a reason (web shows `GateRejectReasonDialog`).** | function present (combined query §2.2) |
| 7 | `090500_fn_scan_gate_pass` | B3, `B3` | **Web scan moves to the `gate-scan` function. OUT on a pass that is already out is refused (`GATE_PASS_ALREADY_OUT`, stricter than web), and a null QR expiry falls back to `expected_in_at`.** | function present |
| 8 | `090600_post_login_link_and_activate_invites` | B5, `B5` | **Web sign-in linking moves to `fn_post_login_link`: guardians link only by a verified phone, students only on one unambiguous match, never into a SUSPENDED / REVOKED membership.** Fixes the guardian guard that blocked the service-role link. | `select has_function_privilege('authenticated','public.fn_post_login_link(uuid)','execute');` → false |
| 9 | `090700_fn_register_kyc_document` | B9, `B9` | No web change (mobile KYC upload RPC). | function present |
| 10 | `090800_fn_discard_own_failed_complaint` | B10, `B10` | Adds two `complaint-media` storage policies (creator, last 10 minutes). No web change. | `select policyname from pg_policies where schemaname = 'storage' and policyname like 'complaint-media creator%';` → 2 |
| 11 | `090900_record_cash_payment_idempotent` | B12, `B12` | **Web cash / cheque recording moves to the `record-cash-payment` function (idempotent, audited, receipt).** Adds `payments.client_request_id`. | `select indexname from pg_indexes where indexname = 'uniq_payments_tenant_client_request';` |
| 12 | `091000_notice_publish_now` | B7, `B7` | **Web "publish now" fans out in SQL (one fan-out per notice). Parents with account-level portal access off get no in-app notice row.** The cron now locks due rows. Adds `notices.client_request_id`. | `select indexname from pg_indexes where indexname = 'uniq_notices_tenant_client_request';` |
| 13 | `091100_chat_message_notifications` | B8, `B8` | **New `CHAT_MESSAGE` in-app row (with a 120-character preview) for every non-sender participant, re-checked for access (open point 3).** | `select tgname from pg_trigger where tgname = 'trg_messages_notify';` |
| 14 | `091200_update_student_guardian_details` | B11, `B11` | No web change (mobile staff edits; audited). | functions present |
| 15 | `091300_parent_complaint_media` | B14, `B14` | Parents can attach and view complaint photos. Web staff gallery (`ComplaintPhotoGallery`). | `select policyname from pg_policies where policyname like '%parent%' and (tablename = 'objects' or tablename = 'documents');` → 4 |
| 16 | `091400_parent_leave_read_and_contacts` | B15, `B15` | Parents with `can_view_attendance` can read their child's leave requests. New contacts RPC (open point 4). | `select policyname from pg_policies where policyname = 'leave_requests_parent_read';` |
| 17 | `091500_approve_refund_reason_required` | B21, `B21` | **Approving or rejecting a refund requires a 3–500 character reason (the web dialog asks for it for approve too). The audit row is written by the function.** | `select pg_get_function_arguments('public.fn_approve_refund'::regproc);` |
| 18 | `091600_fn_admin_update_complaint` | B22, `B22` | No web change (mobile admin edit; property-scoped, open point 5). | function present |
| 19 | `091700_push_notifications` | B16, `B16` | **Creates `device_push_tokens` and `background_jobs`, a statement trigger on `notifications`, and cron jobs `push-dispatch` (every minute; it calls the function only when work is due) and `background-jobs-cleanup`.** No web change. Re-runnable (BWR-6). | `select jobname, schedule, active from cron.job where jobname in ('push-dispatch','background-jobs-cleanup');` |
| 20 | `091800_support_ticket_reply` | B18, `B18` | Tightens `support_ticket_messages` insert (tenant must equal the ticket's). Web path unaffected. | functions present |
| 21 | `091900_push_role_mapping_payloads` | none | **Fee reminder in-app rows get a title and body; a guardian with portal access off no longer gets the in-app fee reminder (email / SMS unchanged, open point 10).** Web-published notices are linked to their notice. One bad invoice no longer aborts the daily run. | `select tgname from pg_trigger where tgname = 'trg_notifications_link_notice';` |
| 22 | `092000_notification_preferences_and_gate_escalation` | B23, `B23` | **D-ADMIN-GATE: admins get gate requests / late returns when no warden can act, plus `GATE_PASS_ESCALATED` after 30 minutes (cron `gate-pass-escalation-scan`, every 5 minutes); per-user push mutes.** Web profile "Notifications" card and `/admin/gate`. | `select jobname from cron.job where jobname = 'gate-pass-escalation-scan';` and `select to_regclass('public.notification_preferences');` |
| 23 | `092100_collab_backend_followups` | B24, `B24` | **Open point 12: admin `COMPLAINT_RESOLVED` becomes property-scoped; revoked or suspended staff stop getting rows; `PAYMENT_RECEIPT` in-app is replaced by `PAYMENT_RECEIVED`. Also: complaint status audit for every client, refund `client_request_id`, plan-expiry cron (`subscription-expiry-scan`, 03:30 UTC), D-TAKEOVER review items, 17 more tables in realtime.** | `select to_regclass('public.guardian_link_reviews'); select jobname from cron.job where jobname = 'subscription-expiry-scan';` |
| 24 | `092200_accountant_student_finance_directory` | B25, `B25` | **D-S3 (open point 16): finance-only Accountants lose base-table reads of `students` / `guardians` / `student_guardians` (no phone, email or guardian columns; no "student added" activity). Accountants with a module grant become property-scoped. Students and parents read only their own guardian links.** Web finance screens switch to the RPCs in the same transaction. | `select policyname from pg_policies where tablename = 'students' and policyname like 'students accountant%';` → only `… granted read` |
| 25 | `092300_guardian_relink_guard` | none | **From a user session, `guardians.profile_id` moves only through the reviewed RELINK or an audited UNLINK by an answering admin. Any other write raises `GUARDIAN_RELINK_REVIEW_REQUIRED`.** No app writes it today. | `select tgname from pg_trigger where tgname = 'trg_guardians_guard_insert_login';` |
| 26 | `092400_confirm_admission_verified_match` | none | **"Confirm & link account" links only an Auth-verified login (confirmed email or phone). Two matching logins give a new `ACCOUNT_AMBIGUOUS`; an unverified student gets "verify your phone or email".** | `select has_function_privilege('authenticated','public.fn_match_verified_account(text,text)','execute');` → false |
| 27 | `092500_revoke_check_rate_limit_from_clients` | none | **Clients can no longer call `check_rate_limit` (S5). Needs the new web `sendPhoneOtp`; an old web build's phone OTP fails with "permission denied".** | `select has_function_privilege('anon','public.check_rate_limit(text,integer,integer)','execute');` → false (true today) |
| 28 | `092600_revoked_roles_and_warden_guardian_scope` | BWR-1 / BWR-5, `BWR5` | **A revoked role assignment is always inactive (trigger; 0 live rows change). Wardens read and edit guardians and guardian links only for students of their own properties (was every guardian in the tenant); Hostel Admins unchanged. The guardian save uses the new `fn_staff_upsert_guardian`, so a sibling's guardian at another property is still re-used, not duplicated.** | `select tgname from pg_trigger where tgname = 'trg_role_assignments_revoked_inactive';` and `select policyname from pg_policies where tablename in ('guardians','student_guardians') order by 1;` → `…_warden` / `…_admin` policies, no `…_write_staff` |
| 29 | `092700_private_role_helpers` | BWR-6, `BWR6` | **The 92 legacy permission helpers (`has_tenant_role`, `is_super_admin`, `can_view_*`, `is_guardian_of_student`, …) move to a new `private` schema that the API does not expose; RLS policies follow them unchanged. The public names become caller-only wrappers: a signed-in user can no longer ask about another user (was any user). Database-internal callers (triggers, SECURITY DEFINER functions, service_role, cron) are unaffected. New `fn_complaint_resolved_by_support` for the "resolved by Super Admin" label.** No visible change; the web and mobile label fall back to the old call until this runs. (Edited 2026-12-09: nested helper calls are rewritten to `private.<fn>`, and PUBLIC EXECUTE on `private` is revoked.) | The private count is 92 only right after this file. After all 38 files: `select count(*) as total, count(*) filter (where prosecdef) as definer from pg_proc where pronamespace = 'private'::regnamespace;` → 105 / 101 (92 moved helpers, plus 13 new: six `rls_my_*` (092900), `fn_notifications_broadcast` (093000), `staff_permission_catalog` / `_default` / `_allowed` (invoker) and `is_payment_recorder` (090100), `gate_pass_manual_code_hash` and `gate_pass_scan_apply` (invoker) (090300)). And `select prosecdef from pg_proc where oid = 'public.is_super_admin(uuid)'::regprocedure;` → false; `select count(*) from pg_proc where pronamespace = 'private'::regnamespace and has_function_privilege('public', oid, 'execute');` → 0 |
| 30 | `092800_security_hardening` | audit security fixes, none | **Bed swap (`swap_allocation_bed`) again checks the caller: Hostel Admin, or a Warden with write scope and `allocations_edit` on both the old and the new bed; anon can no longer call it. `advance_allocation_after_signing` only for the signer, staff with allocation rights, or the service role. `fn_provision_tenant` ("create my hostel") is no longer executable by anon; the hostel name is trimmed and must be 2–120 characters. `complaints.resolved_by` is stamped by the database (the user who moves it to RESOLVED); students and parents can no longer write `resolved_by` / `created_by`; the "resolved by Super Admin" label answers only for RESOLVED / CLOSED complaints. Receipts bucket: staff can no longer upload, overwrite or delete receipt files (only the service-role functions write; HTML / PDF, at most 2 MiB). KYC upload: the tenant / property / student path segments must match the student's own row.** `fn_retry_failed_notifications` becomes service / cron only (the cron runs as postgres, unaffected) and claims rows so overlapping runs cannot double-send. New cron `rate-limits-cleanup` (`*/15`). | `select tgname from pg_trigger where tgname = 'trg_complaints_stamp_resolved_by';`, `select has_function_privilege('anon','public.fn_provision_tenant(text)','execute');` → false (true on 2026-12-09), `select jobname from cron.job where jobname = 'rate-limits-cleanup';`, `select policyname from pg_policies where policyname like 'receipts_finance_%';` → no `_write` / `_update` / `_delete` |
| 31 | `092900_rls_performance` | audit RLS performance, none | No visible change by design: every policy keeps the rows it allowed. Hot-table SELECT policies (students, attendance, invoices, payments, complaints, gate_passes, allocations, gate_events, messages, conversations, conversation_participants) test membership in a set computed once per statement (`private.rls_my_*`); every policy in `public` and `storage` gets `(SELECT auth.uid())`; the duplicate `students admin read` is dropped; new list and lookup indexes. **Takes ACCESS EXCLUSIVE locks with a 15 s lock timeout: quiet window, re-run if it aborts (§2.0 step 4).** | `select proname from pg_proc where pronamespace = 'private'::regnamespace and proname like 'rls\_my\_%' order by 1;` → 6 rows; `select count(*) from pg_policies where tablename = 'students' and policyname = 'students admin read';` → 0 |
| 32 | `093000_notifications_broadcast` | RT1, `RT1` | **The web bell (and mobile v2) switch from `postgres_changes` on `notifications` to the private Broadcast topic `user:<uid>` once `RT1` exists.** A trigger sends an ids-only message for every in-app insert and every `read_at` change; clients re-read through RLS. Clients may only receive their own topic; no client can publish. Without RT1 the new builds keep `postgres_changes`, INSERT events only. `notifications` stays in the `supabase_realtime` publication for older builds (owner step, §8.4). | `select tgname from pg_trigger where tgname = 'trg_notifications_broadcast';` and `select policyname from pg_policies where schemaname = 'realtime' and tablename = 'messages';` → `rt1 user inbox topic receive` |
| 33 | `093100_web_query_rpcs` | WQ1, `WQ1` (informational; web detects each RPC by `PGRST202` / `42883`) | **Web screens that downloaded whole tables move to SQL: accountant Today / Week / Month collections (no longer cut off at 1000 payments), attendance scope, roster and daily counts, the chat list, the "pending" role hint at sign-in.** **Attendance through these RPCs matches RLS: no Super Admin shortcut; the roster needs `students_view` for residents and gate-pass rights for out-pass details.** `fn_attendance_day_roster` is re-created with two extra trailing optional arguments (old calls still resolve). New phone-lookup and `payments(property_id, paid_at)` indexes. | `select pg_get_function_identity_arguments('public.fn_attendance_day_roster'::regproc);` → 9 arguments; `select indexname from pg_indexes where indexname in ('idx_payments_property_paid_at','idx_guardians_phone_norm','idx_students_phone_norm');` → 3 |
| 34 | `093200_edge_support` | audit Edge support, none | **Notification fan-out moves to an outbox: the first 10 SMS / WhatsApp / email sends of a transaction still go out directly; the rest (and every retry) are queued as `NOTIFY_EXTERNAL` jobs that the `notify-dispatch` cron drains every minute with per-channel pacing (defaults 2 email, 5 SMS, 5 WhatsApp per second). A large notice's SMS / email therefore arrive over minutes, not at once.** SMS / WhatsApp / email rows stuck PENDING for 15 minutes become FAILED and are retried (`notification-stuck-sweep`, `*/10`). **Razorpay: a capture is recorded in one transaction; open payment orders are cancelled when cash lands or the invoice is voided or deleted; money that arrives for an unpayable invoice, above the balance or on a stale order is recorded but flagged for reconciliation (audit row + in-app alert to the property's admins and accountants) and never activates the stay.** Gate pushes are claimed before notice pushes. New monitor `fn_payment_capture_health` (service role; no cron). | `select has_function_privilege('authenticated','public.fn_record_gateway_payment(text,text,text,bigint,text,jsonb)','execute');` → false; `select jobname, schedule from cron.job where jobname in ('notify-dispatch','notification-stuck-sweep');` → 2; `select tgname from pg_trigger where tgname in ('trg_payments_stale_payment_orders','trg_invoices_cancel_open_orders','trg_background_jobs_push_priority');` → 3; `select * from public.fn_payment_capture_health(7);` (as postgres / service role) → 0 rows |
| 35 | `20261209090000_complaints_immutable_auto_priority` | CMP1, `CMP1` (mobile uses it only for wording; web is not gated) | **Owner decision 2026-12-09: no one can edit a complaint after it is raised (students, parents, wardens, accountants, admins, Super Admin, Edge Functions, RPCs): title, description, category, priority, location and the other content columns raise `COMPLAINT_IMMUTABLE`. Only status, assignee, resolution and the lifecycle fields change. Priority is set by the database on insert from the title and description (category default as the baseline; a fee / deposit / refund question stays at most MEDIUM unless it describes a hard emergency or a hostel-wide outage; URGENT is reserved for real emergencies; it cannot be corrected later); a client value is ignored.** `fn_admin_update_complaint` keeps its signature but only changes status, assignee and resolution summary (unchanged content keys from older mobile builds are accepted). | `select tgname from pg_trigger where tgname in ('trg_complaints_auto_priority','trg_complaints_immutable_content');` → 2; `select public.fn_complaint_classify_priority('Gas smell in kitchen', '', 'MEDIUM');` → URGENT |
| 36 | `20261209090100_staff_permission_catalog` | PRM1 + Warden Cash collection, `PRM1` | **One staff catalog enforced by a trigger: Accountant = finance only (fee plans, invoices, payments, refunds, reports); Warden = operations only, plus an optional Cash collection toggle (View dues `invoices_view` + Collect `payments_create`, both off by default; Collect needs View dues; scope is the whole property even for a block-scoped Warden). A key outside the role's catalog is refused (`STAFF_PERMISSION_NOT_IN_ROLE_CATALOG`). Existing bags are normalised with an audit row each: the 3 live Wardens that hold every finance key keep only `invoices_view` + `payments_create` and lose 11 keys (payment history, deposit ledger, invoice writes, refunds, fee plans); the 3 live customised Accountant bags lose their operational keys (2026-12-09 read: each holds at least one as true). The raw INSERT policies `payments_staff_insert`, `dep_ledger_staff_insert`, `porders_staff_insert` are dropped for every client role (Accountants too; no client path used them); `activate_allocation` becomes service-role only. Stored receipt files need `payments_view`, or are limited to the payments the caller recorded.** | `select count(*) from pg_policies where policyname in ('payments_staff_insert','dep_ledger_staff_insert','porders_staff_insert');` → 0 (3 today); `select has_function_privilege('authenticated','public.activate_allocation(uuid)','execute');` → false; `select user_id, permissions->'payments_create', permissions->'invoices_view' from public.role_assignments where role = 'WARDEN' and permissions <> '{}';` → three true / true rows and one false / false row |
| 37 | `20261209090200_reallocate_bed` | BED1, `BED1` | **New `fn_allocate_student_bed`: allocate a bed to an existing student in one transaction (allocation PENDING_AGREEMENT + SENT agreement + audit row); a MOVED_OUT student goes back to VERIFIED. Hostel Admin, or staff with `allocations_create` whose write scope covers the bed. Optional idempotency key on `allocations.client_request_id`; a changed retry is refused (`IDEMPOTENCY_KEY_REUSED`).** Web "Assign / Re-allocate / Change bed" calls it first and falls back to the old two-request path on `PGRST202` / `42883`. | `select has_function_privilege('anon','public.fn_allocate_student_bed(uuid,uuid,uuid,date,bigint,bigint,integer,integer,date,date,uuid)','execute');` → false |
| 38 | `20261209090300_gate_pass_manual_code` | GPM1, `GPM1` | **Each QR issue also returns an 8-character manual code (shown XXXX-XXXX), stored only as an HMAC (`gate_passes.manual_code_hash`, key in `private.gate_pass_code_keys`, no client grant). New `fn_issue_gate_pass_codes` (student QR issue) and `fn_scan_gate_pass_by_code` (warden: pass number + code, inside the caller's gate scope, 10 wrong codes per 15 minutes per caller). The QR scan moves into `private.gate_pass_scan_apply` (service-role only) behind `fn_scan_gate_pass`, unchanged for callers.** Until GPM1 exists both apps keep the old Pass ID + QR token manual form. | `select count(*) from private.gate_pass_code_keys;` → 1 (service role); `select has_function_privilege('authenticated','private.gate_pass_scan_apply(uuid,uuid,text,text,text,text,text)','execute');` → false |

### 2.2 One combined check after `db push`

```sql
-- 38 rows, 20261208090000 … 20261209090300
select version from supabase_migrations.schema_migrations where version >= '20261208000000' order by 1;

-- 31 rows: B0 S4 B20 B13 B1 B2 B3 B5 B9 B10 B12 B7 B8 B11 B14 B15 B21 B22 B16 B18 B23 B24 B25 BWR5 BWR6
--          RT1 WQ1 CMP1 PRM1 BED1 GPM1   (092800, 092900 and 093200 insert no key)
select key, deployed_at from public.backend_capabilities order by deployed_at, key;

-- No v2 function is executable by anon; service-only ones are not executable by authenticated.
select p.proname,
       has_function_privilege('anon', p.oid, 'execute')          as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.proname in ('fn_activate_my_invites','fn_decide_gate_pass','fn_scan_gate_pass','fn_post_login_link',
     'fn_register_kyc_document','fn_discard_own_failed_complaint','fn_record_cash_payment','fn_publish_notice_now',
     'fn_fanout_notice','fn_update_student_details','fn_update_guardian_details','fn_parent_hostel_contacts',
     'fn_approve_refund','fn_admin_update_complaint','fn_register_push_token','fn_unregister_push_token',
     'fn_claim_background_jobs','fn_push_dispatch_payloads','fn_add_support_ticket_reply','fn_support_ticket_thread',
     'fn_get_notification_preferences','fn_update_notification_preferences','fn_scan_gate_pass_escalations',
     'fn_property_staff_directory','fn_resolve_guardian_link_review','fn_attendance_day_roster',
     'fn_student_finance_labels','fn_student_finance_directory','fn_student_finance_counts','fn_student_finance_access',
     'fn_match_verified_account','check_rate_limit')
 order by 1;
-- Expect: anon = false everywhere. authenticated = false for fn_post_login_link, fn_publish_notice_now,
-- fn_fanout_notice, fn_claim_background_jobs, fn_push_dispatch_payloads, fn_scan_gate_pass_escalations,
-- fn_student_finance_access, fn_match_verified_account, check_rate_limit. authenticated = true for the rest.

-- 2026-12-09 batch: same check for the functions it adds or re-grants.
select p.proname,
       has_function_privilege('anon', p.oid, 'execute')          as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.proname in ('swap_allocation_bed','advance_allocation_after_signing','fn_provision_tenant',
     'fn_retry_failed_notifications','fn_cleanup_rate_limits','fn_pending_role_hint','fn_collection_totals',
     'fn_my_attendance_scope','fn_attendance_day_roster','fn_attendance_daily_counts','fn_my_conversations',
     'fn_record_gateway_payment','fn_retry_notification','fn_invoke_notify_dispatch','fn_sweep_stuck_notifications',
     'fn_payment_capture_health','fn_complaint_classify_priority','activate_allocation')
 order by 1;
-- Expect: anon = false everywhere. authenticated = false for fn_retry_failed_notifications, fn_cleanup_rate_limits,
-- fn_pending_role_hint, fn_record_gateway_payment, fn_retry_notification, fn_invoke_notify_dispatch,
-- fn_sweep_stuck_notifications, fn_payment_capture_health, activate_allocation. authenticated = true for the rest.

-- v2 cron jobs active (7)
select jobname, schedule, active from cron.job
 where jobname in ('push-dispatch','background-jobs-cleanup','gate-pass-escalation-scan','subscription-expiry-scan',
                   'rate-limits-cleanup','notify-dispatch','notification-stuck-sweep');

-- Tables have RLS enabled and forced
select relname, relrowsecurity, relforcerowsecurity from pg_class
 where relnamespace = 'public'::regnamespace
   and relname in ('backend_capabilities','device_push_tokens','background_jobs','notification_preferences',
                   'gate_pass_escalations','guardian_link_reviews');
```

If a row is missing, stop and read that file's header before continuing. Supabase's own advisors (dashboard →
Advisors) should show no new "RLS disabled" or "function search_path mutable" warning for these objects.

---

## 3. Deploy the Edge Functions

From the web repo, linked to the project:
`supabase functions deploy <name> --project-ref umznrrdqduynifpatslb`. The CLI applies `verify_jwt` from
`supabase/config.toml`. Afterwards, check that each function's "Enforce JWT" toggle in the dashboard matches the
table. Do not run an unscoped `supabase config push` as part of this release; `config.toml` warns that it resets
Auth settings.

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected by the platform. Do not set
them. The table lists only the extra secret **names** each function reads. Check the names exist with
`supabase secrets list --project-ref umznrrdqduynifpatslb` (it shows digests, never values).

> **Superseded rows (2026-12-17):** the `razorpay-*` rows below no longer exist on production. Their replacements:
> `easebuzz-create-order` (`verify_jwt` true), `easebuzz-refund` (true), `easebuzz-webhook` (false) and, written
> 2026-12-26 and not deployed when this note was added, `easebuzz-reconcile` (false; it also reads
> `INTERNAL_FUNCTION_SECRET`). Secrets: `EASEBUZZ_ENV`, `EASEBUZZ_PRODUCTION_KEY`, `EASEBUZZ_PROD_SALT_KEY`,
> `EASEBUZZ_TEST_KEY`, `EASEBUZZ_TEST_SALT_KEY`, optional `EASEBUZZ_RETURN_URL`. Easebuzz calls
> `https://www.hostylia.com/api/easebuzz/webhook`, which forwards to the function. Deploy order: web
> `docs/MEMORY.md`, "Payment hardening (2026-12-26)".

| Function | New / changed | `verify_jwt` | Extra secrets it reads | When |
|---|---|---|---|---|
| `accept-agreement` | new (B4) | true (default) | none | §2.0 step 2 |
| `gate-scan` | new (B3) | true (default) | `INTERNAL_FUNCTION_SECRET` (guardian late-entry SMS through `send-notification`) | step 2 |
| `open-parent-chat` | new (B8) | true (explicit) | none | step 2 |
| `post-login-link` | new (B5) | true (default) | `INTERNAL_FUNCTION_SECRET` | step 2 |
| `publish-notice` | new (B7) | true (explicit) | reads `RESEND_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `MSG91_AUTH_KEY` (and the MSG91 template variables) only to report which channels are available. These are already set for `send-notification`. | step 2 |
| `record-cash-payment` | new (B12) | true (default) | `INTERNAL_FUNCTION_SECRET` (receipt notifications) | step 2 |
| `send-phone-otp` | new (B6) | **false** (explicit; called before login) | none | step 2 |
| `push-dispatch` | new (B16; 2026-12-09 throughput and priority) | **false** (explicit; checks `x-hostylia-internal` itself) | `INTERNAL_FUNCTION_SECRET` (required), `EXPO_ACCESS_TOKEN` (only if Expo "Enhanced push security" is on) | step 2 |
| `generate-receipt` | changed (B12 access; 2026-12-09 rate limits, self callers, recorder-only cash fallback) | true | `INTERNAL_FUNCTION_SECRET` | step 2 |
| `razorpay-create-order` | changed (B17, REL-1; 2026-12-09 payability check, timeout, key-clash recovery) | true | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (live; unchanged) | step 2 |
| `send-notification` | changed (D-EN; 2026-12-09 `drain_outbox`, pacing, timeouts, attempt cap) | true | unchanged: `INTERNAL_FUNCTION_SECRET`, `RESEND_API_KEY`, `RESEND_FROM`, `TWILIO_*`, `MSG91_*`. **New, optional:** `NOTIFY_EMAIL_PER_SECOND` (default 2), `NOTIFY_SMS_PER_SECOND` (default 5), `NOTIFY_WHATSAPP_PER_SECOND` (default 5); set them to your provider plan limits (the Resend free tier is about 2 per second). | step 2 (before 093200 creates the `notify-dispatch` cron) |
| `send-sms-hook` | changed (B6 hook rate limit; 2026-12-09 country allow-list, daily cap, timeout) | **false** (Auth hook) | `SEND_SMS_HOOK_SECRET`, `MSG91_AUTH_KEY`, MSG91 OTP template variables (`MSG91_TEMPLATE_AUTH_LOGIN_OTP` or `MSG91_SMS_TEMPLATES`), optional `MSG91_OTP_VAR`, `MSG91_OTP_MINUTES`. **New, optional:** `SMS_ALLOWED_COUNTRY_CODES` (comma list, default `91`; +91 numbers must be Indian mobiles). `DEV_TEST_PHONES` must stay unset in production (it is only read when `MSG91_AUTH_KEY` is missing). | **after** 092500 (step 5) |
| `razorpay-refund` | not deployed today (R4); 2026-12-09 generic error text | true (default) | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | owner decision |
| `razorpay-webhook` | **changed 2026-12-09, redeploy** (retry-safe, `fn_record_gateway_payment` with fallback, new dedupe key) | false | `RAZORPAY_WEBHOOK_SECRET` | step 2 (works before and after 093200) |

The four new variables are optional; without them the defaults above apply. Set them with
`supabase secrets set NAME=value --project-ref umznrrdqduynifpatslb` **before** deploying the function that reads
them. After the webhook redeploy, new `webhook_events` rows use the key `<payment_id>:<event_type>` for payment
events, `refund:<refund_id>:<event_type>` for refund events, and `<razorpay event id>:<event_type>` (or a random
UUID when there is no event id) for events without a payment entity; old rows stay
and a redelivered capture is re-run safely (it returns DUPLICATE). Optionally limit the Razorpay dashboard
webhook to `payment.captured`, `refund.processed` and `refund.failed`; other events are stored as SKIPPED.

**Never** put any of these secrets in the mobile app, in EAS env, or in an `EXPO_PUBLIC_*` variable.

### 3.1 Push: Vault and cron

1. Vault already holds `INTERNAL_FUNCTION_SECRET` (checked 2026-12-08). It **must equal** the Edge Function
   secret of the same name, because `fn_invoke_push_dispatch()` sends the Vault value and `push-dispatch`
   compares it with its env. If you rotate one, rotate both.
2. The B16 migration schedules `push-dispatch` (`* * * * *`) and `background-jobs-cleanup` (`30 21 * * *`)
   itself. The URL in `fn_invoke_push_dispatch` is hard-coded to this project. 093200 does the same for
   `notify-dispatch` (`* * * * *`, `fn_invoke_notify_dispatch` → `send-notification` `{action: 'drain_outbox'}`,
   same Vault secret, hard-coded URL) and `notification-stuck-sweep` (`*/10`); 092800 adds
   `rate-limits-cleanup` (`*/15`). Outbox health: `select status, count(*) from public.background_jobs where
   job_type = 'NOTIFY_EXTERNAL' group by 1;`.
3. Check that the dispatcher is reachable (after a first push job exists):

   ```sql
   select status, attempt_count, last_error, completed_at from public.background_jobs
    where job_type = 'PUSH_NOTIFICATION' order by created_at desc limit 10;
   select id, status_code, left(content::text, 200) from net._http_response order by created desc limit 5;
   ```

   A `401` means Vault and the function secret differ. Further rows: `docs/PUSH-SETUP.md` §4–§6.
4. FCM v1 key and APNs key go into **EAS credentials**, never Supabase (PUSH-SETUP §2.2, §3).

---

## 4. Tests and generated types

### 4.1 SQL test suites

Do **not** run them against production. The seed writes fixtures into `auth.users` and tenant tables.

There is no pgTAP suite. `supabase/tests/*.sql` are psql scripts (`\set ON_ERROR_STOP`, DO blocks that raise
on the first failure, `OK [label]` lines), so `supabase test db` (which expects pgTAP / `pg_prove` output) is
not the right runner. Use a local stack (Docker + Supabase CLI):

```sh
supabase start
supabase db reset                      # applies every migration incl. the 38 v2 files, then supabase/seed.sql
supabase status                        # copy the DB URL
psql "<local db url>" -v ON_ERROR_STOP=1 -f supabase/tests/rls_tests.sql
psql "<local db url>" -v ON_ERROR_STOP=1 -f supabase/tests/gate_pass_request_notification_tests.sql
# plus the other *_tests.sql files in supabase/tests, and index_sanity.sql (read the plans)
```

If `db reset` does not load the seed, run `psql … -f supabase/seed.sql` first (tests README). An alternative is a
Supabase branch created by the owner. The v2 sections were parsed and partly run on PGlite stubs only (web
MEMORY); **this run is their first real execution.** Full instructions: `docs/qa/V2-QA-MATRIX.md` §5.

**2026-12-09 batch.** `rls_tests.sql` now also holds every merged section of that batch: the 092700 follow-ups
(SEC-A), the 092800 sections (bed swap, retry lockdown, `resolved_by` stamp, agreement advance,
`fn_provision_tenant`, rate-limit cleanup, receipts bucket, KYC path), C1–C10 (093200: gateway capture,
duplicates, stale orders, void, outbox, push priority, stuck sweep, key retirement, capture monitor, single
flight), D1 / RT1, D2 / WQ1, PRM1 with the PRM-CASH blocks 21–25, RLS-PERF-1 … 4 and CMP1, with the B22 and HLP
fixtures patched for CMP1 and 092800. The UI batch appends the BED1 (`fn_allocate_student_bed`) and GPM1 (manual
gate code) suites at the end. None of it was executed; it was parse-checked only. **Run the full suite
on a local stack (`supabase db reset`, then the psql commands above) and get a clean pass before the release
day (§2.0).**
- **Fixed 2026-12-09:** the HLP block used to assert exactly 92 SECURITY DEFINER functions in `private`. After all
  38 files there are 101 (the 92 helpers plus six `rls_my_*`, `fn_notifications_broadcast`,
  `is_payment_recorder` and `gate_pass_manual_code_hash`). It now counts only private definers that have a same-name, same-arguments public
  invoker wrapper (= the 92 moved helpers).
- C10 (single flight) is only meaningful when the local Vault holds `INTERNAL_FUNCTION_SECRET`; without it
  no request is queued and the check adapts its expectation. The RT1 trigger checks print a `SKIP` notice when
  `realtime.messages` has no partition for today.
- RLS-PERF also asks for `EXPLAIN (ANALYZE, BUFFERS)` on admin / warden / parent list queries (students,
  invoices, attendance) on the local stack or a branch, to confirm the hashed SubPlans and the new indexes.

### 4.2 Regenerate types (after `db push`)

Run in **Git Bash**. In Windows PowerShell 5.1, `>` writes UTF-16; if you must use PowerShell, pipe to
`Out-File -Encoding utf8`. You need to be logged in to the Supabase CLI.

```sh
# web (generated file, never hand-edited)
cd hostylia-residence-hub
npx --yes supabase@latest gen types typescript --project-id umznrrdqduynifpatslb --schema public > src/integrations/supabase/types.ts

# mobile (D10); keep the one-line "Generated from live DB <date>" header comment on top
cd ../hostylia-mobile
npx --yes supabase@latest gen types typescript --project-id umznrrdqduynifpatslb --schema public > src/lib/db.types.ts
```

The Supabase MCP `generate_typescript_types` gives the same output.

Then:
- **Web:** drop the untyped casts in `verified-account-match.ts`, `backend-capabilities.ts`,
  `student-finance-directory.ts`, `staff-directory.ts`, `notification-preferences.ts`, `post-login-link.ts`,
  `activate-invites.ts` and `GuardianLinkReviewCard`, and the `client_request_id` casts. Also remove the
  `PGRST202` fallback in `activate-invites.ts` once S4 is live. `tsc` should then lose the 15 stale-type errors.
- **Mobile `src/lib/db.pending.ts`:**
  - **What can leave.** The RPC wrappers can become typed `supabase.rpc(...)` calls: B2, B5a, B9, B10, B11, B15,
    B16, B18, B22, B23, B24, B25. Keep the Zod parsers for `jsonb` results; the generated type is only `Json`.
  - **What stays.** The Edge Function wrappers (`gateScan`, `acceptAgreement`, `postLoginLinkSelf`,
    `confirmStudentAdmission`, `sendPhoneOtp`, the `notice*` publish-notice calls, `openParentChat`,
    `recordCashPayment`), because generated types do not cover Edge Functions. `NotDeployedError`,
    `callPendingRpc` / `invokePendingFunction` and the §5 fallbacks also stay **for this release**; they are
    the capability-based rollback path (§7). Remove them in v2.1.
  - Run `tsc`, then rebuild (no OTA).

---

## 5. Mobile env and EAS

### 5.1 Environment variables per EAS environment

`eas.json` sets no `environment` per profile. **OWNER TODO:** confirm which EAS environment each profile reads
(`eas env:list --environment development|preview|production`). If in doubt, add `"environment": "<name>"` to
each build profile.

| Variable | Kind | development | preview | production | Notes |
|---|---|---|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | plain | required | **required** (config load fails without it) | **required** | same project for all |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | plain | required | **required** | **required** | publishable / anon key only |
| `EXPO_PUBLIC_SENTRY_DSN` | plain | optional | recommended | **required** | empty = Sentry off |
| `SENTRY_ORG`, `SENTRY_PROJECT` | plain | optional | recommended | **required** | source maps |
| `SENTRY_AUTH_TOKEN` | **secret** visibility | optional | recommended | **required** | EAS only, never `.env` |
| `GOOGLE_SERVICES_JSON` | **file** | recommended | recommended (push QA) | **required** (production Android fails config load without it) | `eas env:create --type file` (PUSH-SETUP §2.1) |
| `EXPO_PUBLIC_APP_ENV`, `IOS_APS_ENVIRONMENT`, `APP_ENV` | set in `eas.json` | — | — | — | do not duplicate in EAS env |

Commands for Sentry: `docs/OBSERVABILITY.md`. For the Firebase file: `docs/PUSH-SETUP.md` §2.1. There is no
payment variable: the gateway keys are Edge Function secrets (`EASEBUZZ_*`).

### 5.2 Local `.env` (mobile)

- `RAZORPAY_WEBHOOK_SECRET` was removed from the mobile `.env` on 2026-12-07 (MEMORY Phase 0). The inert
  `EXPO_PUBLIC_RAZORPAY_KEY_ID` line (the app never read it; the key comes from `razorpay-create-order`)
  was deleted on 2026-12-08 (QA REL-7). The file now holds only `EXPO_PUBLIC_SUPABASE_URL`,
  `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and server/script-only values (never `EXPO_PUBLIC_`).
- **OWNER TODO:** run `eas env:list` for all three environments and delete any `RAZORPAY_*`, `MSG91_*`,
  `SUPABASE_SERVICE_ROLE_KEY`, `EXPO_ACCESS_TOKEN` or webhook / internal secret found there.

### 5.3 Firebase and APNs

- **Firebase.** Project `hostylia-489da` and Android app `com.hostylia.mobile`
  (`1:321130189060:android:949032270a27c9d9e60051`) already exist. The local `google-services.json` is
  git-ignored. Still owner steps:
  1. EAS upload of `GOOGLE_SERVICES_JSON` for each environment;
  2. FCM v1 service-account key in `eas credentials` (Android → Google Service Account);
  3. restrict the Android API key to the package plus the release and upload SHA-1 (PUSH-SETUP §2.1–2.2).
- **APNs.** `.p8` key via `eas credentials` (iOS → Push Notifications). `aps-environment` is `production` for
  every EAS device profile (PUSH-SETUP §3).

### 5.4 App Store Connect

Create the app record for `com.hostylia.mobile`, then add to `eas.json`:
`"submit": { "production": { "ios": { "ascAppId": "<numeric Apple ID>", "appleTeamId": "<team>" } } }`.
Never a non-numeric placeholder: it makes every iOS submit fail. Alternatively, an interactive
`eas submit -p ios --profile production` can create the record.

### 5.5 Version

`app.config.ts` has `version: "1.0.0"` and `android.versionCode: 1`. `eas.json` uses
`appVersionSource: "remote"` + `autoIncrement` for production, so EAS owns build numbers.

**Decision (QA REL-3, 2026-12-08): the store version stays `1.0.0`.** "v2" is the internal name of this
rebuild. The app has not been published on either store (`ANDROID-LAUNCH-CHECKLIST.md` still lists the
Play upload as an operator step), and users only ever see the store version string, so the first public
release is `1.0.0` under semantic versioning. `2.0.0` would suggest
a `1.x` that never existed. Later releases follow semver from there.

The real collision risk is the build number, not the version string:
- **Play** rejects an AAB whose `versionCode` is not higher than one already uploaded to any track,
  including internal testing.
- **App Store Connect** rejects a reused `CFBundleVersion`.

**OWNER TODO (one command, before the first production build):** if any AAB was ever uploaded to a
Play track (a v1 AAB exists locally in the ignored `dist-aab/`; it predates Easebuzz, so never upload it), run
`eas build:version:set -p android` to set the remote `versionCode` above it. `eas build:version:get`
shows the current value.

---

## 6. Builds

Preconditions:
- §0 R1–R2 are fixed;
- §2–§4 are done, so the backend is live and the types are regenerated;
- §5 env vars exist.

**Fresh native builds are mandatory:** `expo-localization` was removed (REL-6), and OTA updates are disabled
(`updates.enabled: false`, no `expo-updates` package).

Local gate first (from the mobile repo):

```sh
node node_modules/typescript/bin/tsc --noEmit -p .
node scripts/check-theme-tokens.mjs && node scripts/check-i18n-keys.mjs && node scripts/check-notification-icon.mjs
node node_modules/expo/bin/cli export --platform android --output-dir <scratch dir outside the repo>
node node_modules/expo/bin/cli export --platform ios --output-dir <scratch dir outside the repo>
```

| Purpose | Command | Output |
|---|---|---|
| Dev client (developers) | `eas build --profile development --platform all` | APK + ad hoc iOS dev client (register devices: `eas device:create`) |
| iOS simulator dev client | `eas build --profile development-simulator --platform ios` | simulator build (no push) |
| QA builds (matrix) | `eas build --profile preview --platform all` | internal APK + ad hoc IPA, `EXPO_PUBLIC_APP_ENV=preview`. **Points at production: real money.** |
| Store, Android | `eas build --profile production --platform android`, then `eas submit -p android --profile production` | AAB to the Play **internal** track (`submit.production.android.track`) |
| Store, iOS | `eas build --profile production --platform ios`, then `eas submit -p ios --profile production` | TestFlight (needs §5.4) |

**OWNER TODO:**
- the Play service-account JSON for `eas submit` (EAS credentials or `serviceAccountKeyPath`; never commit it);
- confirm that the `latest` EAS iOS image ships the iOS 26 SDK (Xcode 26), which Liquid Glass needs (V2-PLAN §8).

Store flow and review material: `docs/STORE-PREP.md`.

---

## 7. Rollback plan per layer

| Layer | How to roll back | Limits |
|---|---|---|
| **Client behaviour per item (feature flags)** | Both apps branch on `backend_capabilities`. Deleting a key with a service-role SQL statement (for example `delete from public.backend_capabilities where key = 'B12';`, an owner write) sends web back to its legacy path on the next request. Mobile falls back on its next app start (it caches the set for the session). | Safe only where the legacy path still works (contract §5.2): B1, B2, B3, B7, B12, B16, B18, B21–B24. **Unsafe:** `S4` (the legacy direct updates hit dropped policies and update 0 rows), `B25` (the old accountant policy is gone; finance-only accountants would see blank names), `B13` and `B20` (policy-only; removing the key changes no RLS). 2026-12-09 keys: `RT1` is safe to remove while `public.notifications` is still in the `supabase_realtime` publication (clients return to `postgres_changes`, INSERT only); `WQ1` is informational (removing it changes nothing); `CMP1` only changes mobile wording and `PRM1` is not read by clients, both rules are enforced in SQL. Removing a key never reverts SQL. |
| **Side-effect stop switch** | `select cron.unschedule('push-dispatch');` (also `gate-pass-escalation-scan`, `subscription-expiry-scan`, and from 093200 `notify-dispatch`, `notification-stuck-sweep`). Re-create later with the `cron.schedule` lines from the migration files. | Jobs keep queueing in `background_jobs` and are sent when dispatch resumes (the cleanup job prunes old rows). With `notify-dispatch` stopped, queued SMS / WhatsApp / email (`NOTIFY_EXTERNAL`) wait; the first 10 sends of a transaction still go out directly. |
| **Database** | No down migrations. Roll back with a **new, later-timestamped migration** that restores the definitions you saved in §2.0 step 1 (`pg_get_functiondef` output, policies). New tables, columns and indexes can stay; they are harmless. PITR is the last resort and loses all writes after that time. | Some v2 changes are security fixes (S4, B20, B13, B25, 092300, 092400, 092500, 092600, 092700, and from 2026-12-09 every section of 092800: bed-swap and agreement caller checks, retry and `fn_provision_tenant` lockdown, `resolved_by` stamp, receipts write policies, KYC path rule). Reverting them re-opens the hole. Revert only the misbehaving function, never these. **PRM1 (090100):** never restore the dropped INSERT policies `payments_staff_insert` / `dep_ledger_staff_insert` / `porders_staff_insert`, never re-grant `activate_allocation` to `authenticated`, and never move `receipts_finance_select` back to `can_view_invoices` while any Warden holds `payments_create` / `invoices_view`: that would let the Warden write raw payments or ledger rows, activate a stay without paying, or read every receipt (file header, "Rollback"). 092900 is performance only; to undo it, restore the saved `pg_policies` texts in a new migration. Never edit an applied migration file. |
| **Edge Functions** | New functions: `supabase functions delete <name>`. Mobile treats the gateway 404 as "not deployed" (contract §5.1) and falls back; web only calls them while the capability exists, so delete the key too. Changed functions: redeploy the previous version from `main` / the last tag (`git worktree add ../rollback <ref>` then `supabase functions deploy`). | `send-sms-hook`: the old version has no hook rate limit (pre-B6 state, acceptable). Do not redeploy an old `razorpay-create-order` while any simulation override could be live (REL-1). After 093200, do not roll `send-notification` back to a pre-2026-12-09 version: the old code does not know `drain_outbox`, so queued `NOTIFY_EXTERNAL` sends (the 11th and later of a transaction, and every retry) would never go out. An older `razorpay-webhook` still works after 093200 but loses the retry safety and reconciliation flags. |
| **Web** | Revert the merge with `git revert -m 1 <merge sha>` on `main` (a new commit; Lovable-safe; never force-push). Or redeploy the previous deployment in the hosting provider (**OWNER TODO:** confirm Vercel Instant Rollback). | Old web code after S4 cannot activate invites, and after 092500 old web phone OTP fails ("permission denied"). After 092600, an old web build lets a warden save a guardian whose phone already belongs to a sibling's guardian at another property; it creates a duplicate guardian row instead of re-using it (no error). Roll the database back first, or keep web forward. Rolling back across 092700 needs nothing: the old web build's "resolved by Super Admin" label just shows the resolver's name (or nothing) instead. After CMP1 / PRM1 an old web build still shows complaint edit and priority controls (the database refuses them with `COMPLAINT_IMMUTABLE`) and the old staff editor can send keys outside a role's catalog (refused with `22023`); no data is harmed, but users see errors. |
| **Mobile** | **No OTA** (`updates.enabled: false`). Play: halt the staged rollout, or promote the previous release from the track history. App Store: use phased release and pause it, or remove the version from sale; fixes need a new build and review (request an expedited review). | Users who already updated keep the build until a newer one ships. Backend capability removal (row 1) is the fast mitigation for v2 clients. |

---

## 8. Decisions of 2026-12-08 and open owner points

### 8.1 Decisions and what each changes live

| Decision | What changes for live users once deployed |
|---|---|
| **D-EN** English only (V2-PLAN §2) | Web: `hi.json` and the locale cookie are gone, so anyone who had chosen Hindi sees English; marketing pages no longer claim Hindi. Push tokens store `'en'`; `send-notification` writes `locale: 'en'`. Mobile: no language row, English permission prompts. **OWNER TODO:** check that the MSG91 DLT SMS templates are English (not verifiable from code). |
| **D-ADMIN-GATE** (B23, `092000`) | Wardens unchanged. Hostel Admins newly get `GATE_PASS_REQUESTED` / `LATE_ENTRY` when no warden can act for the property, and one `GATE_PASS_ESCALATED` per pass still pending after 30 minutes (sooner near the out time), from a 5-minute cron. Admins can opt in to every request or late return. Everyone gets per-category push mutes on web (profile Notifications card) and mobile; `GATE_EVENT`, `GATE_PASS_OVERDUE` and `GATE_PASS_ESCALATED` can never be muted. New web route `/admin/gate`. |
| **D-TAKEOVER** (B24 `092100` + `092300`) | A phone sign-in that matches a guardian record already linked to another login no longer moves it. It creates a review item, an audit row and a `GUARDIAN_LINK_REVIEW` alert for the admins who answer for that guardian, and the user stays on Access pending. Admins resolve it on the web dashboard card (RELINK or DISMISS, reason required). With `092300`, a warden or admin can no longer change `guardians.profile_id` by a direct write. |
| **D-S3** (B25, `092200`) | Finance-only Accountants see students only as a finance identity (name, admission number, status, stay terms, room / bed label) for their properties. Phone, email and guardian columns disappear from their web Students list and from the invoice / receipt PDFs they print. Accountants with a student-facing module grant keep full rows, but only for that property. |

### 8.2 Contract §6 open points: recommendation for each

| # | Point (contract §6) | Recommendation |
|---|---|---|
| 1 | S4 first, changes web `activateMyInvites` | **Approve.** The runbook order already does it (090050 is second). It is the most important security fix in the batch. |
| 2 | B3: OUT refused on an ACTIVE pass | **Accept.** It prevents double-OUT records. Staff who mis-scan correct with an IN scan. Brief the gate staff. |
| 3 | B8: chat preview in bell and push | **Keep the preview.** The Android chat channel is lock-screen PRIVATE, and iOS follows the user's "Show Previews" setting. Veto only if parents complain; then change the trigger body to a fixed "New message" (a later migration). |
| 4 | B15: ROLE fallback never exposes a warden's personal phone | **Accept.** The Call button uses the office phone. |
| 5 | B22: property-scoped admin check | **Accept.** Tenant-wide admins still pass; it is stricter than web only for property-scoped admins. |
| 6 | B1.4: KYC batch → one staff notification per 10 minutes | **Accept.** |
| 7 | B11: in-scope warden can change an **unlinked** guardian's phone, and the next verified sign-in with that number links | **Restrict.** Add a later migration that requires HOSTEL_ADMIN for phone edits of guardians with `profile_id is null`, on web and mobile. Until then, monitor the `audit_logs` phone changes. Same risk class as D-TAKEOVER and SEC-1. |
| 8 | B4: a repeated accept never regenerates the first invoice | **Accept** (safer for money). |
| 9 | B16: a known push token can be claimed by another account | **Accept.** The token value never leaves the device and app. |
| 10 | `091900`: guardian with portal access off loses in-app fee reminders and notice rows | **Accept.** It matches the portal switch, and email / SMS are unchanged. |
| 11 | B23: 30-minute default, no UI for `properties.gate_pass_escalation_minutes`; an accountant granted `gate_passes_edit` is not counted as an actor | **Accept for v2.** Set per-property values by SQL on request. Add a property-settings field in v2.1. |
| 12 | B24 behaviour changes | **Accept** all four. Tell admins that `PAYMENT_RECEIPT` bell rows become "Payment received". |
| 13 | D-TAKEOVER: RELINK admin-only with reason, no grace period, review card on web only | **Accept.** Mobile admins get the alert and open it on web. A mobile resolve screen can come in v2.1. |
| 14 | `fn_attendance_day_roster` ships unused | **Accept.** Wire it in v2.1 with device QA of bulk marking. |
| 15 | Web gate reject now asks for a reason | **Accept** (parity with mobile and the B2 rule). |
| 16 | B25 behaviour changes | **Accept.** Tell accountants before release. Grant a `students_*` module per property where an accountant genuinely needs contact details. |
| 17 | Resolved (`student_guardians` tenant-wide read) | Nothing to decide. Run the parent and student profile regression in the QA matrix (J13). |

Other security follow-ups, outside §6:
- S6 (`gate_pass_approvals` insert by any user): restrict it now that web uses B2.
- The SEC-1-class lookups by `profiles.email`: web `provisionStudentPortalAccount` and staff invites (web
  MEMORY, Phase 7 QA).

Schedule both for v2.1. Neither blocks this release.

### 8.3 Completeness check of 2026-12-08: what still needs the owner

Checked against both working trees and (read-only) the live DB. Code items that could be closed were closed
(see mobile `docs/MEMORY.md`, "Phase 7 — completeness gaps"). What is left needs a deploy, a device run or an
owner decision:

| # | Item | Why it is open | Owner action |
|---|---|---|---|
| C1 | S2 notice audience leak (V2-PLAN §1 #13) | The app filters notices client-side, but the tenant-wide RLS policy `notices read published in tenant` stays live until `090200` is deployed (live last migration is still `20261206100000`). | Deploy per §2 and run the RLS suites (§4.1), then QA matrix N6. |
| C2 | Re-upload of a rejected KYC document (V2-PLAN §1 #7) | Needs B9 (`090700_fn_register_kyc_document`); until then the KYC screen sends the student to the web. | Deploy per §2; then QA the in-app upload / re-upload (QA matrix J5 prerequisites, KYC). |
| C3 | Mess menu edit / delete once rated (V2-PLAN §1 #10) | Code locks Edit / Delete once a student rated the menu (the DB triggers would refuse it); never run on a device. | QA matrix J16. |
| C4 | `fn_attendance_day_roster` unused (§8.2 #14) | Wiring it changes bulk marking on every roster screen; needs device QA. | Confirm the v2.1 deferral. |
| C5 | No UI for `properties.gate_pass_escalation_minutes` (§8.2 #11) | Default 30 minutes; set per property by SQL on request. | Confirm the v2.1 deferral. |
| C6 | Parent KYC lock when `can_view_documents` is off | With `can_view_documents` off, RLS returns no `documents` rows, so a parent who may pay (`can_pay_fees`) still sees Pay locked behind the KYC banner even when the child is verified (the server would accept the payment). Mobile matches web. Needs a new SECURITY DEFINER `fn_parent_child_kyc_verified` (later migration, both apps) or a product decision. | Decide: accept web parity for v2, or schedule the RPC for v2.1. Not a release blocker. |
| C7 | S6 `gate_pass_approvals` insert by any actor; SEC-1-class `profiles.email` lookups (web `provisionStudentPortalAccount`, staff invites) | Live policy `gpa_insert_by_actor` still present (read-only check). | Confirm the v2.1 schedule (see the list above). |
| C8 | Real account-deletion request flow (R3) | Copy fixed; the process is still email-only. | Decide before App Store submission. |
| C9 | `app.hostylia.com` (R1) | The app now uses `www`; nothing to do unless you want the `app` subdomain later. | Device re-test (QA matrix J2, J15). |

Rejected after checking (no work needed):
- "`is_student_kyc_verified` / `request_leave` read the user's newest student row, wrong for multi-tenant students"
  (MEMORY Phase 2): `uniq_students_profile` is a global unique index on `students(profile_id)` where
  `deleted_at is null` (present live, read-only `pg_indexes` check), and both functions filter `deleted_at is
  null`. One login can hold at most one live student row, so "newest row" is the only row. A student in two
  tenants is impossible by schema, not mishandled.
- `app/+native-intent.tsx`: only needed when https links are claimed; `app.config.ts` claims none (`hostylia://`
  only), so there is nothing to rewrite.

### 8.4 Production readiness (2-5k concurrent users), 2026-12-09

Source: the 2026-12-09 audit (47 confirmed findings) and its fix workstreams (A security, B RLS performance,
C Edge Functions, D1 realtime / RT1, D2 web query RPCs / WQ1, E mobile lifecycle), plus CMP1 and PRM1 with the
Warden cash toggle. Code for all of it is in the working trees only (see the note at the top). What only the
owner can do:

| # | Owner action | Recommendation |
|---|---|---|
| O1 | Realtime quota for 2-5k concurrent users | Before launch: Pro plan with the spend cap off (or Team), raise Realtime max concurrent connections to about 7,500, move to a larger compute size, then run a load test of sign-in, bell and gate scans at the target concurrency. |
| O2 | Auth password rules | Turn on server-side password strength rules and leaked-password protection in the Auth settings (dashboard). |
| O3 | CAPTCHA and OTP limits | Enable Turnstile in `[auth.captcha]` and the dashboard, then pass `captchaToken` from web, mobile and `send-phone-otp` (code change in all three; not done). Also set `[auth.rate_limit]` `sms_sent` / `token_verifications` conservatively, and restrict MSG91 to India with a daily cap. |
| O4 | `deno.lock` | Run `deno cache` per function and commit the resulting lockfile(s); `.gitignore` ignores a stray root `/deno.lock`, so check the path before committing (the Deno CLI was not available to the agents). Imports are already pinned (`npm:` specifiers). |
| O5 | Drop `notifications` from the Realtime publication | Only after the RT1 web build and the RT1 mobile build are live and older mobile builds have aged out: `ALTER PUBLICATION supabase_realtime DROP TABLE public.notifications; ALTER TABLE public.notifications REPLICA IDENTITY DEFAULT;` (a new migration). Until then old clients keep the `postgres_changes` cost. |
| O6 | `record_manual_payment` still callable by `authenticated` | Revoke it from `authenticated` (new migration) once B12 is live in every environment and no web build uses the fallback; it has no idempotency key and no audit row. |
| O7 | Warden data migration (PRM1) | Tell the Hostel Admins before §2.0 step 4: the 3 live Wardens that hold every finance key keep only Cash collection (`invoices_view` + `payments_create`) and lose 11 keys (payment history, deposit ledger, invoice writes, refunds, fee plans). Each change has a `ROLE_PERMISSIONS_NORMALIZED` audit row. |
| O8 | Raw finance INSERTs for Accountants | Decide. They are blocked now for every client role (no client path used them); keep them blocked unless an Accountant workflow needs direct inserts. |
| O9 | Cash collection on a block-scoped Warden | Decide. Finance checks are per property, so the toggle covers every student of the property; no live Warden is block-scoped today. Accept for v2 (the editor says so) or schedule a block-aware check. |
| O10 | Captured money monitoring | Poll `select * from public.fn_payment_capture_health(7);` with the service role from an external alert job and alert on any row; review payments with `metadata.needs_reconciliation = true` and refund the excess through maker-checker. |
| O11 | Function drift | Live `swap_allocation_bed` had been replaced outside the migrations. Before launch, diff `pg_get_functiondef` and `proacl` of every live SECURITY DEFINER function in `public` against the repo, and stop editing functions in the dashboard or Lovable. |
| O12 | `fn_provision_tenant` for users who already belong to a tenant | Decide whether it should refuse callers with an ACTIVE membership (product choice; not changed). |

Known partial or deferred items (not release blockers unless you say so):

| # | Item | Recommendation |
|---|---|---|
| F1 | Legacy web notice fan-out is kept (paged, 50 concurrent sends) because B7 is not live | Deploy B7 (`091000`) with this batch, then delete the legacy branch in `src/lib/notice.functions.ts`; until then a very large "publish now" can exceed the host request timeout. |
| F2 | Mobile attendance and chat still use client-side queries | Move them to `fn_attendance_day_roster` (9 arguments), `fn_attendance_daily_counts` and `fn_my_conversations` in v2.1; the staff inbox still shares one 300-message window for unread counts. |
| F3 | Payment / invoice pickers read every open invoice (paged, complete) | Build a debounced server-side search combobox in v2.1. |
| F4 | CAPTCHA not wired (O3) | Do it before marketing pushes public sign-ups. |
| F5 | No automatic refund for overpaid or stale captures | Keep it manual: a refund needs a human initiator under maker-checker; staff act on the reconciliation alerts (O10). |
| F6 | Email outbox sends one Resend call per message | Accept; consider the Resend batch API only with a per-row idempotency redesign. |
| F7 | One push-dispatch run at a time | Accept; Expo's project limit (about 600 per second) makes one paced runner safer than parallel runs. |
| F8 | Web `voidInvoice` does not refuse an invoice with captured payments | Add the guard (RPC plus web) in v2.1; today voiding cancels open orders and late captures are flagged. |
| F9 | Property-staff realtime still uses `postgres_changes` (web coalesced, mobile two channels) | Plan a staff Broadcast topic per property after the O1 load test shows the need. |
| F10 | `send-notification` still writes IN_APP rows as PENDING, then updates them | Insert them as DELIVERED in a later change; RT1 already ignores status-only updates. |
| F11 | Per-row RLS helpers remain on `leave_requests`, `visitors`, `refunds`, `deposit_ledger_entries`, `complaint_comments`, `documents` (parent read) | Convert them with the same `rls_my_*` helpers if the load test shows them hot. |
| F12 | Web list screens still use exact counts and no page-size cap | Switch to estimated counts and cap page size in v2.1. |
| F13 | `bump_conversation_updated_at` is SECURITY INVOKER, so a parent's message does not bump `conversations.updated_at` | Fix in its own migration (SECURITY DEFINER, pinned `search_path`); `fn_my_conversations` works around it. |
| F14 | Impersonation banner polls every 5 minutes | Add SUPPORT_SESSION_STARTED / ENDED notifications if a faster banner is needed. |
| F15 | Mobile offline banner uses an HTTP probe, not NetInfo | Install `@react-native-community/netinfo` with the next native build if needed. |
| F16 | A Warden with Cash collection sees "No payments recorded yet." in the web invoice detail (payments hidden by RLS) | Change the copy for Wardens in v2.1. |
| F17 | Device and browser QA of the batch | Run the E-workstream device checks (background > 30 s, badge clears on "Mark all as read", Razorpay / UPI app switch) and the cash-collection toggle on web before release. |
