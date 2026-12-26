# Hostylia Mobile v2: Backend Contract

**Contract version:** 1 (written 2026-12-07; amended 2026-12-08 with B23, owner decision D-ADMIN-GATE, and
B24, owner decision D-TAKEOVER, and B25, decision D-S3, which fixes S3; amended 2026-12-09 with the
production-readiness items SEC-A, RLS-PERF, RT1, WQ1 and EDGE-C, and owner decisions CMP1 and PRM1
including the Warden Cash collection toggle).
**Plan:** `docs/V2-PLAN.md` §6 (items B1–B22) and decisions V*, D*, S*.
**Status:** specification only. Nothing in this file is deployed yet. Every name, column and existing
function below was checked against the web repo (`hostylia-residence-hub`, branch
`feat/mobile-v2-backend`) and the live database (read-only introspection) on 2026-12-07.

> **Payment gateway superseded (2026-12-17).** Easebuzz replaced Razorpay. Everything below that names a
> `razorpay-*` function, key or webhook is a dated record: the functions and secrets are deleted. Today:
> `easebuzz-create-order` (checkout), `easebuzz-webhook`, `easebuzz-refund`, and from 2026-12-26
> `easebuzz-reconcile`. Warden finance keys: WFP1 (web `20261212090000`, 43 keys) replaced the two-key Cash
> collection toggle. See web `docs/MEMORY.md` and mobile `docs/MEMORY.md` (2026-12-26).

This file is the single source of truth that both lanes implement against:

- **Backend lane** (web repo): migrations, Edge Functions, web edits.
- **Mobile lane**: calls exactly these names and shapes, and follows §5 while an item is not deployed.

If an implementation has to deviate (a name, an argument, an error code), change this file in the same
change set and bump the contract version. Do not let the two lanes drift silently.

---

## 0. Conventions used by every item

### 0.1 Migration files and deploy order

All new migrations use `YYYYMMDDHHMMSS_snake_name.sql`, after `20261206100000`. Planned files, in deploy
order (plan §6: B20 → B13 → B1 → B2/B3 → B5/B6 → B4 → B9/B10 → B12/B17 → B7/B8/B11/B14/B15/B21/B22 →
B16 → B18 → B23 → B24 → B25):

| File | Items |
|---|---|
| `20261208090000_backend_capabilities.sql` | B0 |
| `20261208090050_s4_activate_invites_lockdown.sql` | S4 (B5a) |
| `20261208090100_refund_payment_ownership_guard.sql` | B20 |
| `20261208090200_notices_audience_rls.sql` | B13 |
| `20261208090300_gate_kyc_notification_triggers.sql` | B1 |
| `20261208090400_fn_decide_gate_pass.sql` | B2 |
| `20261208090500_fn_scan_gate_pass.sql` | B3 |
| `20261208090600_post_login_link_and_activate_invites.sql` | B5 (the S4 part moved to 090050) |
| `20261208090700_fn_register_kyc_document.sql` | B9 |
| `20261208090800_fn_discard_own_failed_complaint.sql` | B10 |
| `20261208090900_record_cash_payment_idempotent.sql` | B12 |
| `20261208091000_notice_publish_now.sql` | B7 |
| `20261208091100_chat_message_notifications.sql` | B8 (trigger part) |
| `20261208091200_update_student_guardian_details.sql` | B11 |
| `20261208091300_parent_complaint_media.sql` | B14 |
| `20261208091400_parent_leave_read_and_contacts.sql` | B15 |
| `20261208091500_approve_refund_reason_required.sql` | B21 |
| `20261208091600_fn_admin_update_complaint.sql` | B22 |
| `20261208091700_push_notifications.sql` | B16 |
| `20261208091800_support_ticket_reply.sql` | B18 |
| `20261208091900_push_role_mapping_payloads.sql` | Phase 6 role-mapping fixes (§1.5): `FEE_REMINDER` payload and parent portal gate, web `NOTICE_BROADCAST` link trigger. Deploy with B16. |
| `20261208092000_notification_preferences_and_gate_escalation.sql` | B23 (D-ADMIN-GATE): notification preferences, admin gate fallback / opt-in, `GATE_PASS_ESCALATED` scan, push mutes. After `091900` (redefines functions from `090300` and `091700`). |
| `20261208092100_collab_backend_followups.sql` | B24 (D-TAKEOVER and Collab follow-ups): recipient `revoked_at` hygiene, staff directory RPC, complaint status audit, refund request idempotency, `PAYMENT_RECEIVED`, plan-expiry scan, guardian link reviews, attendance roster RPC, realtime publication. After `092000`. |
| `20261208092200_accountant_student_finance_directory.sql` | B25 (S3, D-S3): student finance identity RPCs, Accountant `students` / `guardians` / `student_guardians` RLS narrowed, `fn_aging_invoices` / `fn_add_student_charge` moved onto the finance identity. After `092100`. |
| `20261208092300_guardian_relink_guard.sql` | B24 hardening (D-TAKEOVER, review fix 2026-12-08): `guardians.profile_id` moves from a user session only by a reviewed RELINK or an audited UNLINK; HINT `GUARDIAN_RELINK_REVIEW_REQUIRED`. No capability key (no client branches on it). After `092200`. |
| `20261208092400_confirm_admission_verified_match.sql` | QA SEC-1 (Phase 7, 2026-12-08): service-role `fn_match_verified_account(email, phone)`; B5 `confirm_admission` and web `confirmStudentAdmission` link only an Auth-verified login (new `409 ACCOUNT_AMBIGUOUS`). Deploy with the `post-login-link` EF and the web change. No capability key. |
| `20261208092500_revoke_check_rate_limit_from_clients.sql` | QA BWR-2 / S5 (Phase 7, 2026-12-08): `check_rate_limit` service_role only. **Publish the web `sendPhoneOtp` change first or together**; required before / with the B6 `send-sms-hook`. |
| `20261208092600_revoked_roles_and_warden_guardian_scope.sql` | BWR-1 / BWR-5: revoked means inactive; wardens see guardians only at their own properties. Capability `BWR5`. After `092500`. |
| `20261208092700_private_role_helpers.sql` | BWR-6: user-id helpers move to `private`; caller-only public wrappers. Capability `BWR6`. After `092600`. Edited in place on 2026-12-09 (nested calls go to `private.<fn>`, no `PUBLIC` EXECUTE in `private`). |
| `20261208092800_security_hardening.sql` | SEC-A (production audit, 2026-12-09). No capability key. After `092700`. |
| `20261208092900_rls_performance.sql` | RLS-PERF: set-based `private.rls_my_*` helpers on the hot-table policies, InitPlan wrap of every policy, 12 indexes. No capability key, no client change. After `092800`; takes table locks, apply in a quiet window (re-runnable). |
| `20261208093000_notifications_broadcast.sql` | RT1: in-app inbox over a private Broadcast topic. Capability `RT1`. After `092700`. |
| `20261208093100_web_query_rpcs.sql` | WQ1: web query RPCs (attendance roster / daily counts / scope, conversations, collection totals, pending role hint) and indexes. Capability `WQ1`. After `092700`; drops the 7-argument `fn_attendance_day_roster` of `092100`. |
| `20261208093200_edge_support.sql` | EDGE-C: gateway capture RPC, stale-order cancellation, notification outbox, push priority, stuck sweep, capture monitor. No capability key. **Deploy the Edge Functions of the same change first**, then this after `092800`. |
| `20261209090000_complaints_immutable_auto_priority.sql` | CMP1 (owner decision 2026-12-09): complaints immutable, priority set by the database, B22 narrowed. Capability `CMP1`. |
| `20261209090100_staff_permission_catalog.sql` | PRM1 (owner decision 2026-12-09) incl. the Warden Cash collection toggle, raw finance INSERT policies dropped, `activate_allocation` service-role only, receipt reads. Capability `PRM1`. Runs last. |

B4, B6 and B17 are Edge Function changes only (B6 also edits `send-sms-hook`).

*(2026-12-09)* The batch is now 36 files, `20261208090000` through `20261209090100`, with 29 capability
keys. None is applied: production's newest migration is still `20261206100000` (read-only check,
2026-12-09).

**Deploy rules (review 2026-12-07):**

- B0 (`090000`) must be applied first: every later file ends with an insert into
  `backend_capabilities` and fails (and rolls back) without it.
- S4 (`090050`) comes straight after B0, before every SECURITY DEFINER function in the batch that
  trusts `is_hostel_admin` / `warden_can_write_scope`, so the self-escalation policies are gone before
  those functions exist. Applying the whole batch in one `supabase db push` is equivalent.
- Migrations before the web change set. The web gate scan / visitor check stop writing their own
  in-app rows only when `backend_capabilities` has `B1` (`src/lib/backend-capabilities.ts`), so a
  web build that ships first does not silence gate notifications; `activateOwnInvites` falls back on
  `PGRST202` until `fn_activate_my_invites` exists.

### 0.2 SQL function rules

- Every new function: `SECURITY DEFINER`, `SET search_path = public`, schema-qualified table names.
- Every new function starts with `REVOKE ALL ON FUNCTION … FROM PUBLIC, anon;` and then grants exactly
  what the item says. Supabase grants `EXECUTE` to `anon`/`authenticated` on new functions by default,
  so the `REVOKE` is mandatory.
  - "Grant: authenticated" means `GRANT EXECUTE … TO authenticated, service_role`.
  - "Grant: service_role only" means also `REVOKE … FROM authenticated`.
  - Trigger functions: revoke from `PUBLIC, anon, authenticated`.
- Every function that acts for the caller reads `auth.uid()` and never takes a user id argument.
- New tables: `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`.
- Money is `bigint` paise.

### 0.3 RPC error convention

Every new RPC raises errors as:

```sql
RAISE EXCEPTION '<English message, safe to show>'
  USING ERRCODE = '<sqlstate>', HINT = '<MACHINE_CODE>';
```

PostgREST returns `{ code, message, details, hint }`, and supabase-js exposes the same fields on `error`.

**Mobile rule:** map `error.hint` to a localized message. If `hint` is empty or unknown, show
`error.message`. Never show `details`.

| SQLSTATE | Meaning |
|---|---|
| `28000` | `NOT_AUTHENTICATED` (no `auth.uid()`) |
| `42501` | caller not allowed (`*_FORBIDDEN`) |
| `P0002` | row not found or not visible (`*_NOT_FOUND`) |
| `22023` | invalid argument (`*_INVALID`, `*_REQUIRED`) |
| `23514` | wrong state for this action (`*_STATE`, `*_LOCKED`, …) |
| `23505` | duplicate or conflict (`*_TAKEN`, `*_EXISTS`) |

**Existing functions keep their existing messages** (listed per item). Where this contract adds a hint to
an existing message, the message text does not change. So matching on the message prefix stays valid for
the web.

### 0.4 Edge Function envelope

- **Method:** `POST` only (plus `OPTIONS` for web CORS, using `_shared/cors.ts`).
- **Path:** `/functions/v1/<name>`.
- **Auth:**
  - User-called functions have `verify_jwt = true` (the default; no `config.toml` entry needed). The
    caller sends `Authorization: Bearer <user access token>`, which `supabase.functions.invoke` does
    automatically.
  - Inside, the function resolves the user with `auth.getUser(token)`. A missing or invalid user gives
    `401 UNAUTHORIZED`.
  - `send-phone-otp` and `push-dispatch` are `verify_jwt = false`. Add `[functions.<name>]` entries in
    `supabase/config.toml`.
- **Clients:**
  - Writes that RLS can authorize run through a **user-JWT client**, so RLS and triggers stay the boundary.
  - The service-role client is used only where this contract says so.
- **Success:** `200 { "ok": true, …fields }`.
- **Error:**

```json
{ "ok": false, "code": "UPPER_SNAKE_CODE", "error": "English message, safe to show", "details": {} }
```

  `details` is optional: field issues for `400`, and never a stack trace or secret.

| Status | Codes used by every function |
|---|---|
| 400 | `VALIDATION_FAILED` (Zod issues in `details.issues`) |
| 401 | `UNAUTHORIZED` |
| 405 | `METHOD_NOT_ALLOWED` |
| 429 | `RATE_LIMITED` (`check_rate_limit` refused) |
| 500 | `INTERNAL` (logged server-side; generic message) |

- **No bare 404:** our functions never return a `404` without `ok:false` and one of our own codes. Our
  own codes are always domain-prefixed (`STUDENT_NOT_FOUND`), never plain `NOT_FOUND`. This is how mobile
  tells "function not deployed" apart from "entity not found" (§5.1).
- **Rate limits:** `check_rate_limit(bucket, limit, window_seconds)` via the service-role client. Buckets
  are listed per function.

### 0.5 Idempotency

Retried writes carry an `idempotency_key`:

- It is a UUID v4 that mobile generates **once per user intent**, for example when the confirm sheet
  opens.
- Mobile reuses it for every retry of that intent and never reuses it for a different intent.

Where it is stored is listed per item. A replay returns the original result with `replayed: true` and has
no new side effects. A key reused with different parameters fails with `IDEMPOTENCY_KEY_REUSED`.

### 0.6 B0: capability table (new, tiny)

Several items have no callable surface: B1, B13, B14, B15 (policy part), B20 and B21 are triggers or
policies. Mobile needs to know which ones are live.

```sql
create table public.backend_capabilities (
  key text primary key,              -- 'B1', 'B13', …, 'S4'
  contract_version integer not null default 1,
  deployed_at timestamptz not null default now()
);
alter table public.backend_capabilities enable row level security;
alter table public.backend_capabilities force row level security;
create policy "backend capabilities readable" on public.backend_capabilities
  for select to anon, authenticated using (true);
grant select on public.backend_capabilities to anon, authenticated;
-- no insert/update/delete policies: written only by migrations
```

- It is platform metadata, not tenant data, so there is no `tenant_id`.
- Every migration in §0.1 ends with
  `insert into public.backend_capabilities(key) values ('Bxx') on conflict do nothing;`.
- **Mobile** reads `select key from backend_capabilities`:
  - once before login (anon), and again after login;
  - cached for the session.
- If the table is missing (`PGRST205`, or `42P01` from older PostgREST), mobile treats the set as empty.

---

## 1. Notification payload and deep-link convention

### 1.1 Rules for every new notification row

Notification rows come from triggers, RPCs and functions. All new `IN_APP` rows use
`fn_enqueue_in_app_notification(tenant, property, recipient, event_type, template_key, payload, idempotency_key)`.
That function already exists, is SECURITY DEFINER and is granted to `service_role` only. Its effect:

- it sets `status='DELIVERED'`;
- it ignores duplicates on `(tenant_id, idempotency_key)`.

`payload` (jsonb) **must** contain:

| Key | Type | Rule |
|---|---|---|
| `title` | string | Short, English, shown as-is in the bell and in push. |
| `body` | string | One line, English. May be `''`. |
| `audience` | `'STUDENT' \| 'PARENT' \| 'WARDEN' \| 'ADMIN' \| 'ACCOUNTANT'` | Who the row is for. The same entity opens a different screen per role. |
| one entity key | uuid string | See the key list below. |
| `student_id` | uuid string | Whenever the event concerns one student. **Required for every `PARENT` row**, so mobile can switch to that child. |

Entity keys, one per entity type:

- `gate_pass_id`, `gate_event_id`, `visitor_id`, `document_id`, `complaint_id`
- `refund_id`, `leave_request_id`, `invoice_id`, `payment_id`, `notice_id`
- `conversation_id`, `ticket_id`, `allocation_id`

**There is no `route` / URL key.** Routes are client concerns; web and mobile differ. This matches web
`NotificationBell.tsx`, which derives the route from (entity key + `audience`). Mobile keeps one mapping
table at `src/features/notifications/deep-links.ts` (§1.3).

Optional display extras (any row): `student_name`, `pass_number`, `complaint_number`, `refund_number`,
`invoice_number`, `amount_paise`, `direction`, `is_late`, `event_at`.

### 1.2 Legacy rows the mobile mapper must tolerate

These rows exist today and are not rewritten:

| event_type | What is missing or different | Mobile handling |
|---|---|---|
| `GATE_PASS_OVERDUE` | uses `pass_id` (not `gate_pass_id`); no `audience` | treat `pass_id` as `gate_pass_id`; audience = active staff role |
| `FEE_REMINDER` | no `title`, `body`, `audience` or `student_id`; has `invoice_id` | audience from `template_key` (`fee_reminder_student` → STUDENT, `fee_reminder_parent` → PARENT). Parent: read the invoice by id (RLS) to get `student_id`. Display title "Fee reminder". Rows written after `091900` carry all four keys (§1.5). |
| `PAYMENT_RECEIPT` | only `payment_number`, `amount_paise` | open Fees › Payments; no detail link |
| `KYC_APPROVED` / `KYC_REJECTED` | no `audience` (always the student) | audience = STUDENT |
| `COMPLAINT_RESOLVED` | no `audience` (always admins) | audience = ADMIN |
| `COMPLAINT_SLA_BREACH` | no `title`/`audience` | staff complaint detail |
| `REFUND_APPROVED/REJECTED/COMPLETED/FAILED` | only `refund_number` (+ `reason`) | open the role's refunds list |
| `REFUND_PENDING_VERIFICATION` | only `refund_number` | inbox only (deposit clearance is web-only) |
| `VISITOR_GATE` (before B1) | only `name`, `direction` (no title) | inbox only |
| `NOTICE_BROADCAST` (before B7) | only `title`, `body` | open the notices list. After `091900`, rows from the web "publish now" path are linked to their notice (`notice_id`, and `audience` + `student_id` for students and parents) by a trigger (§1.5). |
| `STAFF_INVITE`, `SUPPORT_SESSION_STARTED` | no entity | inbox only |

When a row lacks `title`, mobile (and push-dispatch, B16) builds one from `event_type`: replace `_` with a
space and use title case.

### 1.3 Deep-link targets (mobile mapping table)

Screen names refer to plan §3/§4.

| event_type | audience | Keys | Target |
|---|---|---|---|
| `GATE_PASS_REQUESTED` | WARDEN; ADMIN on fallback / opt-in (B23) | `gate_pass_id`, `recipient_reason` (B23) | Warden Gate › Approvals; Admin Operations › Gate › Approvals (`passId`) |
| `GATE_PASS_ESCALATED` (B23) | ADMIN | `gate_pass_id`, `student_id` | Admin Operations › Gate › Approvals (`passId`) |
| `GATE_PASS_APPROVED`, `GATE_PASS_REJECTED` (B1) | STUDENT | `gate_pass_id` | Student Gate Pass detail |
| same | PARENT | `gate_pass_id`, `student_id` | Parent Gate Pass tab, child = `student_id` |
| `GATE_EVENT` (B1) | PARENT | `gate_event_id`, `student_id`, `gate_pass_id?` | Parent Home (in/out card) for that child |
| `LATE_ENTRY` (B1) | WARDEN; ADMIN on fallback / opt-in (B23) | `gate_event_id`, `student_id` | Warden Gate › live feed (Admin: Operations › Gate › feed) |
| `GATE_PASS_OVERDUE` | staff | `pass_id`, `student_id` | Warden Brief › overdue out-passes |
| `VISITOR_GATE` (B1) | STUDENT | `visitor_id` | Student Home |
| `KYC_SUBMITTED` (B1) | WARDEN / ADMIN | `document_id`, `student_id` | Warden KYC approvals / Admin Approvals › KYC |
| `KYC_APPROVED`, `KYC_REJECTED` | STUDENT | `document_id` | Student KYC documents |
| `COMPLAINT_*` | any | `complaint_id` | that role's complaint detail |
| `LEAVE_REQUEST_*` | staff / STUDENT | `leave_request_id`, `student_id` | staff Leave review / student Leave |
| `MOVE_OUT_*` | staff / STUDENT | `allocation_id`, `student_id` | staff Student detail / Student Home |
| `FEE_REMINDER` | STUDENT / PARENT | `invoice_id` | Fees › invoice detail |
| `REFUND_PENDING_APPROVAL` | ADMIN | `refund_id` | Admin Approvals › Refunds |
| `NOTICE_BROADCAST` | any | `notice_id` (after B7) | Notice detail (fall back to the notices list) |
| `CHAT_MESSAGE` (B8) | PARENT / WARDEN / ADMIN | `conversation_id`, `student_id` | Chat thread |
| `SUPPORT_TICKET_RESOLVED` | ADMIN | `ticket_id` | Admin support ticket (B18) or web hand-off |
| `PAYMENT_RECEIVED` (B24) | STUDENT / PARENT | `payment_id`, `invoice_id`, `student_id` | Fees › that receipt (parent: child = `student_id`); web `/student/fees`, `/parent/payments` |
| `REFUND_*` (B24 payloads) | WARDEN / ADMIN / STUDENT | `refund_id`, `student_id` | that role's refund screen; web: `/warden/refunds`, `/student/fees`, else `/admin/finance/pnl` |
| `SUBSCRIPTION_EXPIRING`, `SUBSCRIPTION_EXPIRED` (B24) | ADMIN | `subscription_id` | Admin Dashboard (plan banner); web `/admin/settings?tab=billing` |
| `GUARDIAN_LINK_REVIEW` (B24) | ADMIN | `review_id`, `guardian_id`, `student_id` | Mobile: detail sheet ("Review it on the web"); web `/admin/dashboard` review card |

**Any other row:** open the Notifications inbox only.

**Opening a row dismisses it.** Web does `update read_at` then `delete` (policies
"notifications recipient mark read" and "notifications recipient dismiss"); mobile does the same.

### 1.4 Push data and Android channels (used by B16)

The push `data` object contains these fields only (no free-text PII beyond `title`/`body`):

```json
{ "notification_id": "uuid", "event_type": "…", "tenant_id": "uuid", "property_id": "uuid|null",
  "audience": "…", "<entity key>": "uuid", "student_id": "uuid|null" }
```

| Android `channelId` | event_type prefixes |
|---|---|
| `gate` | `GATE_`, `LATE_ENTRY`, `VISITOR_GATE` |
| `fees` | `FEE_`, `PAYMENT_`, `REFUND_` |
| `complaints` | `COMPLAINT_` |
| `notices` | `NOTICE_` |
| `chat` | `CHAT_` |
| `general` | everything else (`KYC_`, `LEAVE_`, `MOVE_OUT_`, `SUPPORT_`, …) |

`general` is a sixth channel, added to the five in plan Phase 6, so that nothing is unrouted.

**Badge.** `push-dispatch` sends `badge` = the recipient's unread `IN_APP` rows **in the push's tenant**
(capped at 100, `fn_push_dispatch_payloads.unread_count`, review fix 2026-12-08). The mobile app sets the same
number in the foreground (exact count for the active tenant, same cap), so the two never disagree.

**Language (D-EN, owner decision 2026-12-08).** Both apps and every notification are English only. Titles and
bodies are the English text the senders write (`payload.title` / `body`, else the push-dispatch fallbacks).
There is no server-side push localization and none is planned; the token's `locale` column is always `'en'`
(kept only for forward compatibility). This replaces the earlier "Hindi push gap" note.

### 1.5 Phase 6 role mapping (audit 2026-12-08)

Push follows every unread `IN_APP` row (B16), so each plan mapping (V2-PLAN Phase 6) was traced to the
code that writes its row: the web-branch migrations, Edge Functions and `src/lib/*.functions.ts`, plus the
live database (read-only, 2026-12-08: event types, payload key sets, triggers, cron jobs). Live had **no**
`device_push_tokens`, `background_jobs` or `backend_capabilities`, and none of the B1 / B8 triggers.

Channel = §1.4 prefix rule (same in `push-dispatch` and mobile `channels.ts`). Target = mobile
`routing.ts` for the role of the workspace the tap lands in (`chooseWorkspaceForPush`: push `tenant_id`,
then the `audience` role, then property, then the parent's child).

| Plan mapping | event_type (template_key) | Source | Recipients | Push keys | Ch. | Mobile target |
|---|---|---|---|---|---|---|
| **Student:** pass decision | `GATE_PASS_APPROVED` / `_REJECTED` (`gate_pass_decision_student`) | B1.1 trigger `trg_gate_passes_notify_decision` (web, mobile RLS and B2 alike) | `students.profile_id` | `gate_pass_id`, `student_id`, `audience` STUDENT | gate | Gate pass detail (`?id=`) |
| **Student:** fee due | `FEE_REMINDER` (`fee_reminder_student`) | `fn_send_fee_reminders` (cron `fee-reminders-daily`, stages T-3 / DUE / T+3 / T+7) | the invoice's student profile | `invoice_id`; **after `091900`** also `student_id`, `audience`, `title`, `body` | fees | Invoice detail (`?id=`) |
| **Student:** complaint update | `COMPLAINT_MESSAGE` (`complaint_message`), `COMPLAINT_RESOLVED_SUBMITTER` | triggers `trg_complaint_comments_notify`, `trg_complaints_notify_submitter_resolved` | complaint participants by verified role (student only while `can_student_view_complaints`); the submitter | `complaint_id`, `audience` | complaints | Complaint detail (`?id=`) |
| **Student:** notice | `NOTICE_BROADCAST` | B7 `fn_fanout_notice` (cron `publish-scheduled-notices`, `publish-notice` EF); web publish-now via `send-notification` | residents of the property (ALL / STUDENTS / CUSTOM) | B7: `notice_id`, `audience`, **`student_id` (amended)**; web path: `notice_id`, `audience`, `student_id` **added by the `091900` trigger** | notices | Notice detail (`?id=`), else Notices |
| **Warden:** new pass | `GATE_PASS_REQUESTED` | `trg_gate_passes_notify_wardens_ins/_upd` | active, unrevoked WARDEN assignments, property null or equal (all blocks; web parity), profile not SUSPENDED / DISABLED. **B23:** plus HOSTEL_ADMINs when no warden can act (fallback) or when they opted in; one row per user | `gate_pass_id`, `audience` WARDEN / ADMIN, `recipient_reason` | gate | Gate › Approvals, pushes the pass (`?passId=`) |
| **Admin:** pass waiting too long (B23) | `GATE_PASS_ESCALATED` (`gate_pass_escalated_admin`) | `fn_scan_gate_pass_escalations` (cron `gate-pass-escalation-scan`, every 5 min) | active, unrevoked HOSTEL_ADMIN, property null or equal; once per pass | `gate_pass_id`, `student_id`, `audience` ADMIN | gate (never muted) | Operations › Gate › Approvals (`passId`) |
| **Admin:** new complaint | `COMPLAINT_CREATED` | `trg_complaints_notify_admin_created` | active HOSTEL_ADMIN, property null or equal | `complaint_id`, `audience` ADMIN | complaints | Complaint detail |
| **Warden:** new complaint | `COMPLAINT_ASSIGNED` | `trg_complaints_notify_warden_assigned_ins/_upd` (auto-assign on insert, or a later assignment) | the assignee (never self-assignment). An unassigned complaint tells no warden (web parity). | `complaint_id`, `audience` WARDEN | complaints | Complaints (`?complaintId=`) |
| **Warden:** late return | `LATE_ENTRY` (`late_entry`) | B1.2 trigger `trg_gate_events_notify` | active, unrevoked WARDEN assignments of the property and block (web `listPropertyWardenIds` rule). **B23:** plus HOSTEL_ADMINs on fallback / opt-in | `gate_event_id`, `student_id`, `audience` WARDEN / ADMIN | gate | Gate › Feed |
| **Warden/Admin:** not back yet | `GATE_PASS_OVERDUE` | `fn_scan_overdue_gate_passes` (cron `gate-overdue-scan`) | HOSTEL_ADMIN + wardens with `can_view_gate_passes` (block-scoped) | `pass_id`, `student_id` (no `audience`: staff) | gate | Gate › Scan (currently out) |
| **Warden/Admin:** KYC submitted | `KYC_SUBMITTED` | B1.4 trigger `trg_documents_notify_kyc_submitted` | HOSTEL_ADMIN of the property + wardens with `warden_can_write_scope`; never the uploader | `document_id`, `student_id`, `audience` | general | Warden Students (`?view=kyc`); Admin Approvals › KYC (`?doc=`) |
| **Admin:** refund pending | `REFUND_PENDING_APPROVAL` | `trg_refunds_notify_status_change` | active HOSTEL_ADMIN, property null or equal | `refund_id` (no `audience` in the row; **push-dispatch fills `ADMIN`**) | fees | Approvals › Refund detail |
| **Parent:** child out / in / late | `GATE_EVENT` (`gate_event_parent`) | B1.2 trigger `trg_gate_events_notify` | linked guardians: live link, both portal switches, `can_view_gate_events` | `gate_event_id`, `gate_pass_id`, `student_id`, `audience` PARENT | gate | Home of that child (`?child=`) |
| **Parent:** fee due | `FEE_REMINDER` (`fee_reminder_parent`) | `fn_send_fee_reminders` | live link with `can_pay_fees`; **after `091900` the IN_APP row also needs both portal switches** (`is_paying_parent`); EMAIL / SMS unchanged | `invoice_id`; after `091900` also `student_id`, `audience`, `title`, `body` | fees | Invoice detail (`?id=&child=`; legacy rows `?owner=`) |
| **Parent:** chat | `CHAT_MESSAGE` (`chat_message`) | B8 trigger `trg_messages_notify` | participants not left, not the sender; **re-checked at send time (amended)**: a PARENT needs a live, portal-enabled link to the conversation's student, a WARDEN / HOSTEL_ADMIN an active unrevoked assignment | `conversation_id`, `student_id`, `audience` | chat | Chat thread (`?conversationId=&child=`) |
| **Parent:** notice | `NOTICE_BROADCAST` | as Student notice | B7: live link with `sg.portal_access_enabled` and `can_view_notices` to a resident; **IN_APP row also needs `guardians.portal_access_enabled` (amended)** | `notice_id`, `audience` PARENT, **`student_id` (amended / `091900`)** | notices | Notice detail (`?id=&child=`) |

Also pushed for these roles, routed the same way: Parent `GATE_PASS_APPROVED` / `_REJECTED` (B1.1, pass
detail), Student `VISITOR_GATE` (B1.3, Home), Warden / Admin `COMPLAINT_SLA_BREACH` (complaint), Student /
Parent `KYC_*`, `LEAVE_REQUEST_*`, `MOVE_OUT_*`. Rows with no mobile screen for the role (Admin
`CHAT_MESSAGE` when an admin was added as a participant, Warden `REFUND_PENDING_VERIFICATION`, `STAFF_INVITE`,
`SUPPORT_SESSION_STARTED`) open the inbox detail sheet.

**Fixes made by the audit (all additive, none deployed):**

1. `091900` `fn_send_fee_reminders`: `FEE_REMINDER` IN_APP rows gain `title`, `body`, `audience`,
   `student_id`, `student_name`; the parent IN_APP row needs both portal switches (a portal-disabled guardian
   was getting an in-app row, and would have got a push, for an invoice they cannot open). Same
   idempotency keys; each invoice in its own exception block.
   - Text: student title "Fee due in 3 days" / "Fee due today" / "Fee overdue by 3 days" / "Fee overdue
     by 7 days"; parent title "{student_name}: fee due today" (same phrases); body
     "Invoice {number} · ₹{amount} · due {DD Mon}".
2. `091900` trigger `trg_notifications_link_notice` (BEFORE INSERT, `NOTICE_BROADCAST` IN_APP rows without
   `notice_id`): reads the notice id from `send-notification`'s idempotency key
   (`NOTICE_BROADCAST:IN_APP:notice_broadcast:{recipient}:{notice id}`), checks it is a notice of the same
   tenant (and property), adds `notice_id`, `priority`, `category`, `audience_type`, and `audience` +
   `student_id` for a resident student or a portal-enabled guardian of one. Staff get `audience` only for a
   WARDENS / ACCOUNTANTS notice. Any error leaves the row unchanged.
3. B7 (`091000`, amended): STUDENT / PARENT rows carry `student_id`; a parent's IN_APP row also needs
   `guardians.portal_access_enabled` (SMS / WhatsApp / email unchanged).
4. B8 (`091100`, amended): stale participants (unlinked or portal-disabled parent, revoked warden / admin)
   get no `CHAT_MESSAGE`.
5. `push-dispatch` (amended): `audience` fallback for legacy rows (`REFUND_PENDING_APPROVAL`,
   `SUPPORT_TICKET_RESOLVED` → ADMIN, `REFUND_PENDING_VERIFICATION` → WARDEN, then the template-key suffix
   `_student` / `_parent` / `_warden` / `_admin`); fixed titles and bodies for legacy `FEE_REMINDER`,
   `PAYMENT_RECEIPT` and `COMPLAINT_SLA_BREACH` rows instead of the title-cased event type and an empty body.
6. Mobile: Student `VISITOR_GATE` → Home (was the detail sheet); `data.ts` applies the same fixed-audience
   fallback for an older dispatcher; inbox labels for `COMPLAINT_ASSIGNED`, `REFUND_PENDING_VERIFICATION`,
   `REFUND_COMPLETED`, `REFUND_FAILED` (en; hi removed by D-EN).

**Known and left as is (web parity or out of scope):**

- Web "publish now" still writes the IN_APP row for a guardian whose **account** portal switch is off
  (`src/lib/notice.functions.ts` checks only the link switch). Fixing it is a web `src` edit; the push then
  opens a notice the parent cannot read ("not found"), never another family's data.
- Legacy recipient queries (`COMPLAINT_CREATED`, `REFUND_PENDING_*`) filter
  `is_active = true` but not `revoked_at IS NULL` (`GATE_PASS_REQUESTED` checks both since B23). Web revocation sets both, so only a hand-edited row
  could leak.
- The student is not told when a complaint moves to IN_PROGRESS or is assigned (web parity).
- `FEE_OVERDUE` is SMS only; there is no IN_APP row, so no push. `FEE_REMINDER` at T+3 / T+7 covers it.

---

## 2. Items

Each item lists: kind, ported source, exact surface, authorization, errors, idempotency, observable
behaviour, web edits, RLS tests. Items appear in deploy order.

### B20: Refund ownership guard (S1), migration

- **Fixes:** S1. `refunds_student_insert` checks only `can_student_edit_finance(student_id)`, and
  `fn_refunds_guard_amount` never checks that the payment belongs to that student, tenant or property.
- **New trigger function:** `fn_refunds_guard_ownership()`. SECURITY DEFINER.
- **Trigger:** `trg_refund_0_guard_ownership` (amended during implementation; was
  `trg_refunds_0_guard_ownership`), `BEFORE INSERT OR UPDATE OF payment_id, tenant_id, property_id,
  student_id, allocation_id ON public.refunds FOR EACH ROW`. BEFORE triggers fire in name order, and
  `trg_refund_0_…` sorts before every existing one (`trg_refund_maker_checker`, `trg_refund_number`,
  `trg_refunds_guard_amount`, `trg_refunds_guard_deposit`). The ownership check therefore runs before
  both advisory locks (numbering and balance), and a derived `property_id` is in place before
  `trg_refund_number` uses it. The old name would have fired after `trg_refund_number`. Internal name
  only; no client surface changes.
- **Logic:**
  1. Load `payments` by `NEW.payment_id`. If there is none, raise `'Payment not found'`
     (`P0002`, `REFUND_PAYMENT_NOT_FOUND`).
  2. A null `NEW.tenant_id` / `NEW.property_id` is filled from the payment (both columns are NOT NULL;
     RLS WITH CHECK still runs on the final row). `student_id` is never derived.
     If `NEW.tenant_id`, `NEW.property_id` or `NEW.student_id` is then distinct from the payment's, raise
     `'This payment does not belong to this student'` (`42501`, `REFUND_PAYMENT_MISMATCH`).
  3. If `NEW.allocation_id` is not null, the allocation must have the same `tenant_id` and `student_id`.
     Otherwise raise `'This allocation does not belong to this student'` (`42501`,
     `REFUND_ALLOCATION_MISMATCH`).
- **Observable:**
  - A refund insert or update whose ids do not match the payment is rejected for every role.
  - Matching inserts behave exactly as today. Existing amount and deposit guard messages are unchanged:
    - `'Payment not found'`
    - `'A simulated payment cannot be refunded'`
    - `'Only a captured payment can be refunded (payment status: %)'`
    - `'Refund amount exceeds the refundable payment balance …'`
- **Student refund request (mobile, direct RLS insert after B20).** Insert into `refunds`:
  - `tenant_id`, `property_id`, `student_id`, `payment_id` (all taken from the student's own payment
    row);
  - `amount_paise`, `reason` (3–500 chars), `mode` (`ORIGINAL_METHOD|BANK_TRANSFER|CASH|OTHER`);
  - `status='PENDING_APPROVAL'`, `initiated_by = auth.uid()`;
  - `refund_number = ''` (the trigger fills it), `allocation_id = null`,
    `requires_deposit_clearance = false`.
- **RLS tests:**
  - A student refunds own payment → allowed.
  - A student refunds another student's payment, in the same tenant and cross-tenant → denied with
    `REFUND_PAYMENT_MISMATCH`.
  - Staff refund with a mismatched `student_id` → denied.

### B13: Notices audience RLS (S2), migration

- **Fixes:** S2 (mobile breakage #13). Policy `"notices read published in tenant"` shows every audience
  to every tenant member.
- **New helpers.** SECURITY DEFINER, STABLE. Grant: authenticated (used inside policies).
  - `fn_is_tenant_staff(_tenant_id uuid) returns boolean`. True when the **caller** (`auth.uid()`) has a
    `role_assignments` row with `is_active`, `revoked_at is null`, and `role in ('HOSTEL_ADMIN','WARDEN','ACCOUNTANT')`.
    It is tenant-wide, as today.
  - `fn_student_can_read_notice(_notice_id uuid, _tenant_id uuid, _property_id uuid, _audience_type text) returns boolean`.
    All of the following must hold for the caller (`auth.uid()`):
    - `can_student_view_notices(auth.uid())`;
    - a live `students` row exists with `profile_id = auth.uid()`, `tenant_id = _tenant_id` and
      `property_id = _property_id`;
    - and either `_audience_type in ('ALL','STUDENTS')`, or `_audience_type = 'CUSTOM'` with a
      `notice_recipients` row for `(_notice_id, that student's id)`.
  - Both must be SECURITY DEFINER. The `notice_recipients` RLS is staff-only, so a plain subquery inside
    the policy would always be false for students.
  - Neither takes a user id (QA BWR-4, 2026-12-08). A SECURITY DEFINER helper granted to `authenticated`
    that accepted any user id would let a signed-in caller ask "is user X staff in tenant Y" about
    someone else. The first-draft `(_user_id, ...)` signatures are dropped if present.
- **Policies:**
  - Drop `"notices read published in tenant"`.
  - Add `"notices read published staff"`: SELECT, `status='PUBLISHED' and deleted_at is null and fn_is_tenant_staff(tenant_id)`.
  - Add `"notices read published student"`: SELECT, `status='PUBLISHED' and deleted_at is null and fn_student_can_read_notice(id, tenant_id, property_id, audience_type)`.
  - Unchanged: `"notices read by linked parent"` (ALL/PARENTS), `"notices author or admin manage"`, and
    insert/update policies.
- **Observable reads:**

| Caller | Before | After |
|---|---|---|
| Student | every PUBLISHED notice in the tenant | own property only; `ALL`/`STUDENTS`, plus `CUSTOM` where they are a recipient |
| Parent | via the tenant policy (any audience) and the parent policy | parent policy only: `ALL`/`PARENTS`, linked child's property, `can_view_notices` |
| Warden (even with an empty permission bag), Accountant, Hostel Admin | tenant-wide | unchanged (D9) |
| Tenant member with no role and no student row | tenant-wide | nothing |

- Realtime on `notices` follows the same RLS.
- Expiry is still filtered client-side (`expires_at`), as today.
- **Web edits:** none. The web student feed simply receives fewer rows.
- **RLS tests:**
  - A student sees ALL/STUDENTS in own property.
  - A student does not see PARENTS, WARDENS, ACCOUNTANTS, another property's notice, or CUSTOM without
    a recipient row.
  - A student sees CUSTOM with a recipient row.
  - A parent sees PARENTS but not STUDENTS.
  - A warden with `permissions='{}'` sees all audiences.
  - An accountant sees all.
  - A cross-tenant student sees nothing.

### B1: Notification triggers, migration and web edit

All trigger functions are SECURITY DEFINER, wrap their body in
`BEGIN … EXCEPTION WHEN OTHERS THEN RAISE WARNING …`, and never block the business write. This is the
same pattern as `fn_notify_wardens_gate_pass_request`.

**Times** in `body` are formatted in the property timezone: `properties.timezone`, falling back to
`'Asia/Kolkata'`, with `'DD Mon, HH12:MI AM'`. This is the same format as `fn_scan_overdue_gate_passes`.

**Shared recipient definitions:**

- **Guardians of S:** `student_guardians sg join guardians g` with:
  - `sg.student_id = S`, `sg.unlinked_at is null`;
  - `sg.portal_access_enabled` and `g.portal_access_enabled`;
  - `g.deleted_at is null`, `g.profile_id is not null`;
  - `sg.can_view_gate_events = true`.

  This is stricter than web `scanGatePass`, which did not check the portal flags.
- **Student of S:** `students.profile_id` where it is not null.

#### B1.1 Gate pass decided → student and guardians

- **Trigger:** `trg_gate_passes_notify_decision`, `AFTER UPDATE OF status ON gate_passes`,
  `WHEN (old.status in ('PENDING_WARDEN','PENDING_PARENT','DRAFT') and new.status in ('APPROVED','REJECTED'))`.
- **Rows:**

| Recipient | event_type | template_key | idempotency_key |
|---|---|---|---|
| student | `GATE_PASS_APPROVED` / `GATE_PASS_REJECTED` | `gate_pass_decision_student` | `gate_pass_decision:{pass_id}:{status}:{recipient}` |
| each guardian | same | `gate_pass_decision_parent` | same pattern |

- **Payload:**
  - Always: `title`, `body`, `audience` (`STUDENT` or `PARENT`), `gate_pass_id`, `pass_number`,
    `student_id`, `student_name`, `status`, `out_at`, `expected_in_at`.
  - On rejection: `decision_reason`.
- **Text:**
  - Student, approved: `title` "Gate pass approved"; `body` "Pass {pass_number} approved. Return by {expected_in_at}."
  - Student, rejected: `title` "Gate pass rejected"; `body` "Pass {pass_number} was rejected" plus
    `: {reason}` when there is one.
  - Parent: `title` "{student_name}: gate pass approved/rejected"; `body` "Out {out_at} · back by {expected_in_at}".

#### B1.2 Student gate events → guardians (all) and wardens (late only)

- **Trigger:** `trg_gate_events_notify`, `AFTER INSERT ON gate_events FOR EACH ROW`. It handles student
  rows (`student_id is not null`) here and visitor rows in B1.3.
- `is_late` is already final, because `trg_ge_curfew` is a BEFORE trigger.

**To each guardian:**

- `event_type` `GATE_EVENT`, `template_key` `gate_event_parent`.
- `idempotency_key` `gate_event:{event_id}:{recipient}`.
- Payload: `title`, `body`, `audience='PARENT'`, `gate_event_id`, `gate_pass_id` (may be null for a manual
  scan), `student_id`, `student_name`, `direction`, `is_late`, `event_at`, `pass_number` (may be null).
- Text:
  - OUT: `title` "{student_name} left the hostel".
  - IN, on time: `title` "{student_name} is back".
  - IN, late: `title` "{student_name} returned late".
  - `body`: "{event_at}" plus " · pass {pass_number}" when there is one.

**To wardens, only when `direction='IN' and is_late`:**

- Recipients: active `WARDEN` role_assignments in the tenant, with `property_id is null` or equal.
  - If `NEW.block_id` is not null: `ra.block_id is null or ra.block_id = NEW.block_id`.
  - If `NEW.block_id` is null: `ra.block_id is null`.
  - This is the web `listPropertyWardenIds` rule.
- `event_type` `LATE_ENTRY`, `template_key` `late_entry`.
- `idempotency_key` `late_entry:{event_id}:{recipient}`.
- Payload: `title` "Late return: {student_name}", `body` "Returned at {event_at}", `audience='WARDEN'`,
  `gate_event_id`, `gate_pass_id`, `student_id`, `student_name`, `pass_number`, `event_at`.

**Not notified:** the student, for their own scan.

#### B1.3 Visitor at gate → host student

- Same trigger, for rows with `visitor_id is not null`.
- `event_type` `VISITOR_GATE`, `template_key` `visitor_gate`.
- `idempotency_key` `visitor_gate:{event_id}`.
- Payload: `audience='STUDENT'`, `visitor_id`, `visitor_name`, `direction`, `gate_event_id`, `student_id`
  (the host).
- Text: `title` "Your visitor {name} has arrived" or "Your visitor {name} has left"; `body` "{event_at}".

#### B1.4 KYC submitted → wardens and admins (new event)

- **Trigger:** `trg_documents_notify_kyc_submitted`, `AFTER INSERT ON documents`,
  `WHEN (new.owner_type='STUDENT' and new.storage_bucket='kyc-documents' and new.verification_status='PENDING' and new.deleted_at is null)`.
- **Recipients:**
  - Active `HOSTEL_ADMIN` assignments, with `property_id is null` or equal to `NEW.property_id`.
    `audience='ADMIN'`.
  - Active `WARDEN` assignments for which `warden_can_write_scope(user, tenant, property, NULL)` is true.
    This is the same check `fn_decide_kyc_document` uses, so only people who can act are told.
    `audience='WARDEN'`.
- `event_type` `KYC_SUBMITTED`, `template_key` `kyc_submitted`.
- `idempotency_key` `kyc_submitted:{student_id}:{recipient}:{floor(epoch(created_at)/600)}`. This
  collapses a batch upload (several documents within 10 minutes) into one notification per staff member.
- Payload: `title` "KYC submitted", `body` "{student_name} uploaded {document type, underscores replaced by spaces}",
  `audience`, `document_id`, `document_type`, `student_id`, `student_name`.

#### Web edits shipped with B1

These remove double notifications. In `src/lib/operations.functions.ts`:

1. **`scanGatePass`:** delete the `IN_APP` `gate_event` dispatch loop and the `IN_APP` `late_entry`
   warden loop.
   - **Keep** the guardian `SMS` `late_entry` dispatch.
   - `listPropertyWardenIds` becomes unused, so delete it.
2. **`checkVisitor`:** delete the `IN_APP` `visitor_gate` dispatch.
3. **`decideGatePass`:** replace `gp.expected_return_at` with `gp.expected_in_at` in the approved-SMS
   (`return_by`). This fixes breakage #1 on the web. The SMS itself stays.

`_shared/msg91.ts`: `expected_in_at` is **added** to the `return_by` alias list; the old aliases stay
(amended during implementation; v1 said "unchanged").

**Implemented (amended during implementation)** in `20261208090300_gate_kyc_notification_triggers.sql`:

- New helper `fn_format_property_time(ts, property_id) → text` (SECURITY DEFINER, service_role only), used
  for every time in `body` and for the B2 SMS `return_by`.
- All staff recipient queries also require `role_assignments.revoked_at IS NULL`; guardian queries also
  require `student_guardians.tenant_id = NEW.tenant_id`.
- B1.3 payload also carries `event_at` and the legacy key `name` (= `visitor_name`) so pre-B1 bell
  renderers keep working.
- B1.4 never notifies the uploader (`documents.created_by`), e.g. an admin uploading for a student.
- SMS is unchanged and sent by exactly one path per event: `gate_pass_approved` by web `decideGatePass`
  **or** B2; guardian `late_entry` by web `scanGatePass` **or** the `gate-scan` EF. The triggers are
  IN_APP only. Deploy the B1 migration **before** the web change, otherwise web scans briefly produce no
  in-app rows.

#### Observable and tests

- **Behaviour:** every pass decision, student scan and visitor scan creates the rows above, whichever
  client did the write (web, mobile direct RLS, B2, B3). Nobody receives two in-app rows for one event.
- **RLS tests:** notifications land only for linked, portal-enabled guardians with `can_view_gate_events`:
  - unlinked guardian → none;
  - `portal_access_enabled=false` → none;
  - another tenant's warden → none;
  - a warden of another block → no `LATE_ENTRY`.

### B2: `fn_decide_gate_pass`, RPC

- **Signature:**
  `fn_decide_gate_pass(p_pass_id uuid, p_decision text, p_reason text DEFAULT NULL) RETURNS public.gate_passes`.
  SECURITY DEFINER. Grant: authenticated.
- **Ports:** `decideGatePass` (`operations.functions.ts`), adding a row lock and a server-side approver
  type.
- **Logic:**
  1. `auth.uid()` must exist; otherwise `28000 NOT_AUTHENTICATED` (`'Not authenticated'`).
  2. `p_decision in ('APPROVED','REJECTED')`; otherwise `22023 GATE_DECISION_INVALID`.
     `p_reason` is at most 300 chars (`22023 GATE_REASON_TOO_LONG`) and is trimmed; empty becomes null.
     **REJECTED requires a reason** (`22023 GATE_REASON_REQUIRED`, `'A reason is required to reject a gate pass'`),
     checked after the idempotent-retry step 5 (amended during implementation; v1 had it optional, web
     still sends none). Mobile: make the reject sheet's reason field required.
  3. `SELECT … FROM gate_passes WHERE id = p_pass_id AND deleted_at IS NULL FOR UPDATE`. None:
     `P0002 GATE_PASS_NOT_FOUND` (`'Gate pass not found'`).
  4. **Authorization:** `is_hostel_admin(uid, tenant, property)` gives approver type `HOSTEL_ADMIN`.
     Otherwise `can_edit_gate_passes(uid, tenant, property, block_id)` gives `WARDEN`. Otherwise
     `42501 GATE_FORBIDDEN` (`'You are not allowed to decide this gate pass'`) **if the caller can see the
     pass** (`can_view_gate_passes`, or `can_student_view_gate_passes` for its own student), else
     `P0002 GATE_PASS_NOT_FOUND`, so another tenant's pass id looks missing (amended during implementation).
  5. If the status already equals `p_decision`: return the row unchanged. This is the idempotent retry;
     no new approval row is written.
  6. If the status is not in `('PENDING_WARDEN','PENDING_PARENT','DRAFT')`:
     `23514 GATE_PASS_NOT_PENDING` (`'This gate pass is no longer pending (status: %)'`).
  7. Update the pass:
     - APPROVED: `status`, `warden_approved_by = uid`, `warden_approved_at = now()`.
     - REJECTED: `status`, `decision_reason = p_reason`.
  8. Insert `gate_pass_approvals(tenant_id, property_id, gate_pass_id, approver_type, approver_user_id=uid, decision, reason)`.
  9. On APPROVED, when the student has a phone, send an SMS. This keeps parity with the web SMS, with
     the typo fixed.

     ```sql
     PERFORM fn_dispatch_notification('SMS','gate_pass_approved', {phone}, {name, pass_id: pass_number, return_by: expected_in_at formatted}, 'GATE_PASS_APPROVED', tenant, property, pass_id)
     ```

     Wrap it in an exception block, so an SMS failure never fails the decision.
  10. Return the updated row.
- **Notifications:** B1.1 fires from the status update.
- **Idempotency:** step 5, plus the row lock.
- **RLS tests:**
  - A warden of the property → allowed.
  - A warden with `gate_passes_edit:false` → `GATE_FORBIDDEN`.
  - A warden of another block → forbidden.
  - Cross-tenant → `GATE_PASS_NOT_FOUND` or forbidden.
  - A student → forbidden.
  - Deciding twice with the same decision → same row; one approval row.
- **Note:** if web `decideGatePass` is later switched to this RPC, remove its own SMS at the same time.

### B3: `gate-scan` Edge Function → `fn_scan_gate_pass`, EF and RPC

**QR content** (unchanged, from web `CameraQrScanner.tsx`): the JSON string `{"id":"<pass uuid>","t":"<token>"}`.
`gate_passes.qr_token_hash = sha256_hex(token)`.

#### RPC

- **Signature:**
  `fn_scan_gate_pass(p_pass_id uuid, p_token text, p_direction text, p_idempotency_key text, p_device_id text DEFAULT NULL) RETURNS jsonb`.
  SECURITY DEFINER. Grant: authenticated. The EF calls it with the user JWT; mobile calls the EF, not the
  RPC.
- **Logic:**
  1. Check `uid`, then `p_direction in ('IN','OUT')` (`22023 GATE_DIRECTION_INVALID`).
  2. Check `p_idempotency_key`: 8–100 chars (`22023 IDEMPOTENCY_KEY_INVALID`).
  3. Lock the pass (`FOR UPDATE`, `deleted_at is null`). None: `P0002 GATE_PASS_NOT_FOUND`.
  4. **Authorization:** `can_manage_gate_events(uid, tenant, property)` and
     (`is_hostel_admin(uid, tenant, property)` or `can_edit_gate_passes(uid, tenant, property, block_id)`).
     Otherwise `42501 GATE_FORBIDDEN` if the caller can see the pass (admin, `can_view_gate_passes`,
     `can_manage_gate_events`, or its own student), else `P0002 GATE_PASS_NOT_FOUND` (amended during
     implementation).
  5. **Replay:** if `gate_events` has `(tenant_id, idempotency_key = 'mscan:' || p_idempotency_key)`,
     return its result with `replayed: true`. No other checks run. If that event belongs to another pass
     or direction: `23505 IDEMPOTENCY_KEY_REUSED` (amended during implementation). The replayed `status`
     is the pass's **current** status.
  6. If `qr_token_hash` is null: `23514 GATE_PASS_NO_QR` (`'This pass has no QR issued'`).
  7. **OUT only:** if `coalesce(qr_expires_at, expected_in_at) < now()`, raise
     `23514 GATE_PASS_QR_EXPIRED` (`'This QR has expired'`).
  8. If `encode(extensions.digest(p_token,'sha256'),'hex') <> qr_token_hash`: `22023 GATE_PASS_TOKEN_INVALID`
     (`'Invalid QR code'`).
  9. **State:**
     - OUT requires `status = 'APPROVED'`. `ACTIVE` gives `23514 GATE_PASS_ALREADY_OUT`; this is
       stricter than web, which re-accepts OUT on ACTIVE.
     - Any other status gives `23514 GATE_PASS_NOT_APPROVED` (`'Cannot check out from status %'`).
     - IN requires `status = 'ACTIVE'`; otherwise `23514 GATE_PASS_NOT_ACTIVE` (`'Pass not currently active'`).
  10. Insert `gate_events`:
      - `tenant_id`, `property_id`, `block_id`, `student_id`, `gate_pass_id`;
      - `direction`, `method='QR'`, `recorded_by=uid`, `device_id`;
      - `idempotency_key='mscan:'||key`.

      The curfew BEFORE trigger sets `is_late`, and the B1 AFTER trigger notifies.
  11. Update the pass: OUT sets `status='ACTIVE'` and `actual_out_at=now()`. IN sets `status='COMPLETED'`
      and `actual_in_at=now()`.
  12. Return:

      ```json
      { "gate_event_id": "uuid", "gate_pass_id": "uuid", "student_id": "uuid", "student_name": "…",
        "pass_number": "…", "direction": "IN|OUT", "status": "ACTIVE|COMPLETED", "is_late": false,
        "event_at": "iso", "replayed": false }
      ```

#### Edge Function `gate-scan`

- `verify_jwt = true`.
- **Request:**

  ```json
  { "pass_id": "uuid", "token": "string(8..200)", "direction": "IN|OUT",
    "idempotency_key": "uuid", "device_id": "string(≤100)?" }
  ```

  Mobile parses the QR JSON into `pass_id` and `token`.
- **Flow:**
  1. Rate limit with bucket `gate-scan:{uid}`, 120 per 60 s.
  2. Call the RPC with the user-JWT client.
  3. If `is_late && direction=='IN' && !replayed`, send the late-entry SMS to guardians. This keeps
     web parity: for each guardian with `can_view_gate_events` and a phone, call `send-notification` with
     the `x-hostylia-internal` secret:
     - `channel 'SMS'`, `templateKey 'late_entry'`;
     - `variables {name, property, time, pass_number}`;
     - `eventType 'LATE_ENTRY'`;
     - `referenceId '{gate_event_id}-late-sms-{last4}'`.

     This is best-effort and never fails the response.
- **200:** `{ ok: true, …RPC result }`.

**Errors:**

| Status | code |
|---|---|
| 403 | `GATE_FORBIDDEN` |
| 404 | `GATE_PASS_NOT_FOUND` |
| 409 | `GATE_PASS_ALREADY_OUT`, `GATE_PASS_NOT_APPROVED`, `GATE_PASS_NOT_ACTIVE`, `GATE_PASS_QR_EXPIRED` |
| 409 | `IDEMPOTENCY_KEY_REUSED` (amended during implementation) |
| 422 | `GATE_PASS_TOKEN_INVALID`, `GATE_PASS_NO_QR` |

Plus the common codes. RPC argument errors (`GATE_DIRECTION_INVALID`, `IDEMPOTENCY_KEY_INVALID`) surface as
`400 VALIDATION_FAILED`; `NOT_AUTHENTICATED` as `401 UNAUTHORIZED`.

**Implemented** in `supabase/functions/gate-scan/index.ts`: the user-JWT client is
`createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization } } })`; the service-role
client is used only for `check_rate_limit` and the read-only guardian/property lookup for the SMS. The
guardian SMS also skips soft-deleted guardians (`guardians.deleted_at`). No `config.toml` entry
(`verify_jwt = true` is the default).

- **Idempotency:** `idempotency_key`, stored as `gate_events.idempotency_key = 'mscan:'||key` and unique
  per tenant. Retry with the same key after a timeout.
- **RLS tests:**
  - A warden of the property scans → allowed.
  - A warden with `gate_events:false` → forbidden.
  - A cross-tenant warden → not found or forbidden.
  - Wrong token → invalid.
  - OUT after expiry → expired; IN after expiry → allowed.
  - A replay returns the same event id.

### B5: `post-login-link`, EF (plus the S4 fix)

#### B5a: `fn_activate_my_invites()` (S4 fix, see §3)

- **Signature:** `fn_activate_my_invites() RETURNS jsonb`. SECURITY DEFINER. Grant: authenticated.
- **Effect:** for `user_id = auth.uid()` only:
  - `tenant_memberships`: `status 'INVITED'` → `'ACTIVE'`, with `joined_at = coalesce(joined_at, now())`.
  - `role_assignments`: `is_active false` → `true` where `revoked_at is null`.
- **Returns** `{ "memberships_activated": int, "roles_activated": int }`. Idempotent.
- **Same migration:**
  - drop the policies `"self activate tenant_memberships"` and `"self activate role_assignments"`;
  - switch web `activateMyInvites` (`admin-staff.functions.ts`) and `activateInvitesForUser`
    (`post-login.functions.ts`) to `supabase.rpc('fn_activate_my_invites')`.
- **Implementer must check first:**
  - grep web for any other self-update of those two tables;
  - confirm how "suspended staff" is represented. If suspension is `is_active=false` with
    `revoked_at is null`, the RPC must not re-activate it. Add a `suspended_at` check, or document it.
- **Implemented (amended during implementation)** in
  `20261208090050_s4_activate_invites_lockdown.sql` (moved out of `090600` after review so that it
  deploys first):
  - Checked: the only self-updates of the two tables in web were `activateMyInvites` and
    `activateInvitesForUser`; both now call the RPC through `src/lib/activate-invites.ts` (with a
    PGRST202 fallback to the old direct updates until the migration is live). Staff revocation
    (`revokeStaff`) sets `is_active=false` **and** `revoked_at`, so `is_active=false and revoked_at is null`
    is exactly a pending invite.
  - Memberships: also require `revoked_at is null`. Roles: also require the user's membership of that
    tenant to be `ACTIVE` after the membership step, so a `SUSPENDED`/`REVOKED` member's pending role
    stays inactive.
  - Anon gets `42501` (no grant); `NOT_AUTHENTICATED` is raised only for an authenticated call with no
    `auth.uid()`.
  - `is_hostel_admin` and `warden_can_write_scope` also require `revoked_at is null` (same signature;
    no live row changes result: revocation already sets `is_active=false`).
  - Capability key `S4` is inserted by `090050`, `B5` by `090600`.

#### Edge Function `post-login-link`

- `verify_jwt = true`.
- **Ports:** `resolvePostLoginDestination` (linking part only) and `confirmStudentAdmission`.
- **Rate limit:** `post-login-link:{uid}`, 20 per 600 s.

**Request:** `{ "action": "self" }` (the default when the body is empty) or
`{ "action": "confirm_admission", "student_id": "uuid" }`.

##### `action: "self"`

Called once after every successful login, before workspace resolution. Steps run in order, all with the
service-role client, for the caller's own uid:

1. `fn_link_public_applicant(uid)` (existing; service_role only). Its jsonb result is returned as
   `applicant`.
2. **Guardian link.** Only if `auth.users.phone_confirmed_at is not null`; this is stricter than web,
   which used the phone without checking confirmation.
   - Set `profile_id = uid` and `portal_access_enabled = true` on every guardian with:
     - `profile_id is null` and `deleted_at is null`;
     - `normalize_phone(phone) = normalize_phone(auth phone)`.
   - Do it in SQL; do not scan the whole table in JS as web does.
3. **Student link.** Only if the user has no guardian link after step 2.
   - Same phone rule on students with `profile_id is null` and `deleted_at is null`.
   - Exclude public applicants (`status='APPLICANT' and metadata->>'origin'='apply_form'`).
   - Then upsert `tenant_memberships` ACTIVE, and insert a `STUDENT` `role_assignments` row if one is
     missing. This is web `linkStudentProfiles`.

It never provisions a tenant (`fn_provision_tenant` stays web-only, V6), and never activates invites
(B5a).

It is acceptable to implement steps 1–3 as one service-role SQL function,
`fn_post_login_link(p_user_id uuid) returns jsonb` (grant: service_role only), called by the EF.

**200:**

```json
{ "ok": true, "applicant": { "linked": false, "reason": "no_match" },
  "guardians_linked": 0, "students_linked": 0, "student_link_reason": "no_match" }
```

**Implemented (amended during implementation):**

- Steps 1–3 are `fn_post_login_link(p_user_id uuid) returns jsonb` (service_role only), in the same
  migration as B5a. The EF passes the uid from `auth.getUser(<bearer token>)` only.
- New response field `student_link_reason` (string or null; informational, mobile may ignore it):
  `no_verified_phone`, `guardian_account`, `already_linked`, `no_match`, `ambiguous`,
  `membership_blocked`, `record_already_linked`, or `null` when a student was linked.
- Step 3 is stricter than web: a student is linked only when **exactly one** unlinked live student
  matches (two siblings sharing a parent's number link nothing), never when the user already has a
  live student, and never into a tenant where the user's membership is `SUSPENDED`/`REVOKED`. The
  membership upsert only promotes `INVITED` → `ACTIVE`.
- Guardian and student auto-links each write an audit row (`GUARDIAN_AUTO_LINKED`,
  `STUDENT_AUTO_LINKED`).
- **Pre-existing bug fixed in the same migration:** `fn_guardians_guard_self_update` raised
  "Guardians may only update their own …" for the service-role guardian link (no staff `auth.uid()`),
  so web's phone link could never link a guardian. The guard now returns early when `auth.uid() is null`
  (the same rule `fn_students_guard_self_update` already uses). End users are still guarded.
- A failing `fn_link_public_applicant` is swallowed (web parity) and reported as
  `applicant: { linked: false, reason: "error" }`.

##### `action: "confirm_admission"`

Staff link a student record to an existing account (plan Phase 3, "link account").

- **Authorization:** `has_tenant_role(uid, student.tenant_id, 'HOSTEL_ADMIN')` or
  `warden_can_write_scope(uid, tenant, property, NULL)`. Otherwise `403 ADMISSION_FORBIDDEN`.
- **Logic:** the same as web `confirmStudentAdmission`:
  - match the login on **Auth-verified identity only** (QA SEC-1, 2026-12-08): service-role
    `fn_match_verified_account(student.email, student.phone)` (migration 20261208092400) unions
    `auth.users` rows whose confirmed email equals the student email (case/space-insensitive) or whose
    confirmed phone has the same `normalize_phone` value; deleted, banned and anonymous users never match.
    `public.profiles.email` / `phone` are never used (users can self-set them without verification). No
    match is `ACCOUNT_NOT_FOUND`; more than one distinct login is `ACCOUNT_AMBIGUOUS` and nothing is linked;
  - refuse if that profile is already linked to a live student;
  - update `students.profile_id`;
  - upsert the membership;
  - insert a `STUDENT` role row with `granted_by = uid`;
  - create a guardian from auth metadata only if the student has no live guardian link.
- **Audit:** `STUDENT_ACCOUNT_LINKED`, `entity_type 'students'`.
- **200:** `{ "ok": true, "student_id": "uuid", "profile_id": "uuid", "guardian_created": boolean }`.

**Errors:**

| Status | code | When |
|---|---|---|
| 404 | `STUDENT_NOT_FOUND` | student missing or archived |
| 403 | `ADMISSION_FORBIDDEN` | caller is not admin or in-scope warden |
| 409 | `STUDENT_ALREADY_LINKED` | `students.profile_id` is already set |
| 409 | `ACCOUNT_NOT_FOUND` | no verified login matches. Message: "No verified account uses this student's phone or email yet. Ask them to sign in once and verify their phone or email, then confirm again." |
| 409 | `ACCOUNT_AMBIGUOUS` | the student's email and phone belong to two different verified logins (SEC-1). Message: "More than one account matches this student's contact details. Link it on the web after checking with the student." |
| 409 | `ACCOUNT_LINKED_ELSEWHERE` | that account already has a student record |

- **Idempotency:** `self` is naturally idempotent. A `confirm_admission` retry returns
  `409 STUDENT_ALREADY_LINKED`. Mobile treats that as success when the returned
  `details.profile_id` equals the expected profile; the EF includes `details.profile_id` for this case.
- **Implemented (amended during implementation):**
  - Authorization runs **before** the already-linked check, so `details.profile_id` is never shown to a
    caller who may not confirm (web checked `profile_id` first).
  - The "account already linked elsewhere" check uses the service role (another tenant's student is
    invisible under RLS, but `uniq_students_profile` is global); a `23505` on the link update also maps
    to `ACCOUNT_LINKED_ELSEWHERE`.
  - The `STUDENT` role is inserted only when no unrevoked one exists (web inserted unconditionally).
  - Guardian-from-metadata failure is logged and does not fail the request (the link already
    succeeded); `guardian_created` is then `false`.
  - The `admission_approved` SMS is sent like web (send-notification, best-effort).
  - Rate limit: `post-login-link:{uid}` covers both actions.
- **RLS tests:**
  - **S4:** after the migration, a user's direct update of their own `role_assignments.role` → denied;
    `fn_activate_my_invites` activates only INVITED and not-revoked rows.
  - A guardian with an unconfirmed phone is not linked.

### B6: `send-phone-otp`, EF and hook

#### Edge Function `send-phone-otp`

- `verify_jwt = false`, because it is called before login.
- **Ports:** `sendPhoneOtp` (`auth-otp.functions.ts`), login intent only. There is no in-app signup (V6).
- **Request:** `{ "phone": "string" }`. Accepts a 10-digit Indian mobile, `+91…`, or `91…`, validated with
  the same rule as web `indianMobileSchema`. The phone is normalized to `+91XXXXXXXXXX` (web
  `normalizeIndianPhone`).
- **Flow:**
  1. Run `phone_registration_state(phone)` (service role).
     - `auth_variant` or `profile_only` → `409 PHONE_REGISTERED_OTHER_FORMAT`, with the message
       "This phone number is already registered. Please log in with your existing account."
     - An RPC failure → `503 OTP_UNAVAILABLE`.
  2. Rate limit with `check_rate_limit('otp:' || phone, 5, 600)`.
     - Also `check_rate_limit('otp-ip:' || client_ip, 30, 600)`, where `client_ip` is the first entry of
       `x-forwarded-for`.
     - Exceeded → `429 RATE_LIMITED` ("Too many OTP requests. Please wait a few minutes and try again.").
  3. `auth.signInWithOtp({ phone })` with an anon-key client (no session). Default `shouldCreateUser`,
     same as web: admin-created guardians and students get their auth user on the first OTP.
     A GoTrue error → `502 OTP_SEND_FAILED`, with the GoTrue message.
- **200:** `{ "ok": true }`. Mobile then calls `supabase.auth.verifyOtp({ phone, token, type: 'sms' })`
  directly.
- **Idempotency:** none. Every call can send an SMS; the rate limits are the guard.

#### Hook `send-sms-hook` (edit)

After the signature check and before MSG91:

- run `check_rate_limit('otp-hook:' || <10-digit normalized phone>, 5, 600)` with the service-role client;
- if refused, return HTTP `429` with
  `{ "error": { "http_code": 429, "message": "Too many OTP requests. Please wait a few minutes and try again." } }`.

The bucket differs from the EF's, so one send counts once in each. This also covers clients that call
`signInWithOtp` directly.

- **Client view:** the error surfaces on `signInWithOtp`. Mobile shows the rate-limit text when
  `error.message` contains "Too many", and a generic message otherwise. The exact wrapping GoTrue applies
  to hook errors is **unverified**; check once on a branch.

**Implemented (amended during implementation):**

- `send-phone-otp` runs the rate limits **before** `phone_registration_state` (so the registration
  lookup is not an unthrottled oracle): `otp-ip:{ip}` (30/600 s, skipped when the platform gives no
  client IP, so there is no shared "unknown" bucket), then `otp:{phone}` (5/600 s), then the state check.
- A `check_rate_limit` failure is `503 OTP_UNAVAILABLE` (same as a state-check failure).
- A GoTrue `429` (its own resend window, or the hook's limit) is `429 RATE_LIMITED`; when GoTrue's text
  is "you can only request this after N seconds" that text is passed through as `error`.
- The phone is normalized as `+91` + the last 10 digits after the web regex passes.
- Web's dev-only test-parent bypass is not ported.
- *(Review 2026-12-07)* `client_ip` (the `otp-ip:` bucket, and agreement `ip_address` in B4) is
  `cf-connecting-ip` (set by the Cloudflare edge, not client-controlled), then `x-real-ip`, and only
  then the first `x-forwarded-for` entry; values that are not an IP are ignored
  (`_shared/http.ts` `clientIp`).
- `send-sms-hook`: the limiter **fails open** (logs, sends anyway) if `check_rate_limit` itself errors
  or the Supabase env is missing, so a limiter outage cannot block every login. It runs after the
  signature check, before the MSG91/dev-bypass branch.

### B4: `accept-agreement`, EF

- `verify_jwt = true`.
- **Ports:** `acceptAgreementClickwrap` and `generateFirstInvoiceForAllocation` (`student.functions.ts`).
  Fixes breakage #8.
- **Request:** `{ "agreement_id": "uuid", "document_hash": "string(8..200)" }`.
  - `document_hash` is the FNV-1a hex of the agreement text the student saw.
  - Web uses `fnv1a(AGREEMENT_TEXT)` in `AgreementViewer.tsx`.
  - Mobile must hash the **identical** v1 text, and store the text in one shared constant.
- **Rate limit:** `accept-agreement:{uid}`, 10 per 600 s.
- **Flow:**
  1. Load the agreement (service role, `deleted_at is null`). None → `404 AGREEMENT_NOT_FOUND`.
  2. The agreement's student must have `profile_id = uid` and `deleted_at is null`. Otherwise
     `403 AGREEMENT_FORBIDDEN`.
  3. Status:
     - `SIGNED`: when `signed_by_user_id = uid`, continue at step 5 with `already_signed: true`;
       otherwise `409 AGREEMENT_NOT_SIGNABLE`.
     - `VOID` or `DECLINED`: `409 AGREEMENT_NOT_SIGNABLE`.
  4. Update with the **user-JWT** client. The `"agreements student sign"` policy and the
     `fn_agreements_guard_self_update` guard stay the boundary.
     - Set `status='SIGNED'`, `signed_at=now`, `signed_by_user_id=uid`, `signature_method='CLICK_CONSENT'`.
     - Set `signature_evidence = { accepted_at, ip_address, user_agent, document_hash, channel: 'mobile', app_version }`:
       - `ip_address`: first `x-forwarded-for` entry;
       - `user_agent`: the request header;
       - `app_version`: from an `x-app-version` header the mobile sends.
  5. `rpc('advance_allocation_after_signing', { p_agreement_id })` with the user client.
  6. First invoice, with the service role: port `generateFirstInvoiceForAllocation` exactly, but compute
     `billing_period_start/end`, `issue_date` and `due_date` in the **property timezone** (D6). Web uses
     server UTC.
     - `23505` on `uniq_invoices_alloc_period` gives invoice status `exists`.
     - Any other failure gives status `failed`. It is logged and does not fail the request (web parity).
- **200:**

  ```json
  { "ok": true, "already_signed": false,
    "allocation_status": "PENDING_PAYMENT|PENDING_AGREEMENT|null",
    "invoice": { "status": "created|exists|skipped|failed", "invoice_id": "uuid|null" } }
  ```

  `skipped` means the allocation has no fee plan or a zero subtotal.
- **Idempotency:** natural. The signed state is re-entrant, and the invoice is protected by the unique
  index.
- **Errors:** `403 AGREEMENT_FORBIDDEN`, `404 AGREEMENT_NOT_FOUND`, `409 AGREEMENT_NOT_SIGNABLE`, plus the
  common codes.
- **Implemented (amended during implementation)** in `supabase/functions/accept-agreement/index.ts`:
  - Signable statuses: `DRAFT`, `SENT`, `VIEWED` (the `agreements.status` check allows only these plus
    `SIGNED`, `DECLINED`, `VOID`). Any other non-`SIGNED` status is `409 AGREEMENT_NOT_SIGNABLE`.
  - The update is filtered to those statuses and must return a row. If RLS silently skips it (for
    example the student's `student_profile_edit` permission is off), the EF returns
    `403 AGREEMENT_FORBIDDEN`, or continues as `already_signed` if a concurrent tap signed it. (Web
    reported success and still generated the invoice.)
  - `signature_evidence.app_version` is `null` when `x-app-version` is absent; `ip_address` /
    `user_agent` fall back to `"unknown"` like web.
  - If `advance_allocation_after_signing` fails, the EF returns `500 INTERNAL`; the signature is kept, and
    a retry takes the `already_signed` path and re-runs the (idempotent) advance.
  - `already_signed: true`: nothing is generated if **any** non-draft invoice was ever issued for the
    allocation, VOID and soft-deleted included (review 2026-12-07). A live first invoice (the web note
    text "Security deposit + first month, generated on agreement acceptance.") is returned as `exists`;
    otherwise `skipped`. Only when no invoice exists at all (the first call signed but stopped before
    billing) is it generated now. A failed lookup gives `failed` and generates nothing. So a repeated
    tap never re-creates a first invoice an admin voided, and a retry in a later month never creates a
    second move-in invoice. (Web regenerates unconditionally.)
  - `exists` also returns the existing `invoice_id` (looked up after the `23505`).
  - `allocation_status` is read after the advance with the service role; `null` when the agreement has
    no allocation (then `invoice.status` is `skipped`).

### B9: `fn_register_kyc_document`, RPC

- **Signature:**
  `fn_register_kyc_document(p_student_id uuid, p_document_type text, p_storage_path text, p_original_filename text, p_mime_type text, p_size_bytes bigint) RETURNS jsonb`.
  SECURITY DEFINER. Grant: authenticated.
- **Ports:** `registerDocument` (`student.functions.ts`, KYC branch), with superseding limited to the
  **same document type**.
- **Upload first.** Bucket `kyc-documents`, path
  `{tenant_id}/{property_id}/students/{student_id}/{document_type}/{epoch_ms}-{safe_filename}`. This is
  the web path, and the `"kyc student self write"` storage policy checks segment 3 = `students` and
  segment 4 = own student.
- **Logic:**
  1. Check `uid`.
  2. Load the student (`deleted_at is null`). Then require `can_student_edit_profile(uid, p_student_id)`;
     otherwise `42501 KYC_FORBIDDEN`.
  3. `p_document_type in ('AADHAAR','COLLEGE_ID','PHOTO','OTHER')`; otherwise `22023 KYC_TYPE_INVALID`.
  4. `p_storage_path` must start with `{tenant}/{property}/students/{student_id}/`; otherwise
     `22023 KYC_PATH_INVALID`.
  5. The object must exist in `storage.objects` (`bucket_id='kyc-documents'`, `name=p_storage_path`);
     otherwise `22023 KYC_FILE_NOT_UPLOADED`.
  6. For AADHAAR, COLLEGE_ID and PHOTO: if a live document of that type is `PENDING` or `VERIFIED`, raise
     `23505 KYC_DOCUMENT_EXISTS`. OTHER allows at most 5 live documents (`23505 KYC_DOCUMENT_LIMIT`).
  7. Insert into `documents`:
     - `tenant_id`, `property_id` (from the student), `owner_type='STUDENT'`, `owner_id`;
     - `document_type`, `storage_bucket='kyc-documents'`, the path, filename, mime and size;
     - `status='AVAILABLE'`, `verification_status='PENDING'`, `created_by=uid`.

     `trg_validate_kyc_document` enforces format and size. Its messages pass through unchanged as
     `23514`; mobile shows them as-is (for example `'File is too large. Maximum size is 5 MB. …'`).
  8. Soft-delete (`deleted_at=now()`, `deleted_by=uid`) the owner's live `REJECTED` documents of the
     **same type**.
  9. Return `{ "document_id": "uuid", "superseded": int }`.
- **Notifications:** B1.4 (`KYC_SUBMITTED`) fires on the insert.
- **Idempotency:** `uniq_documents_bucket_path` makes a retried call with the same path fail with
  `23505`. Mobile treats `23505` with no hint as already registered, and refetches.
- **KYC gate (D8):** after upload, mobile re-calls `rpc('is_student_kyc_verified', { _user_id })`
  (existing; grant: authenticated).
- **Implemented (amended during implementation)** in `20261208090700_fn_register_kyc_document.sql`:
  - A missing or archived student also gives `42501 KYC_FORBIDDEN` (not distinguishable from someone
    else's student).
  - Blank filename or mime, filename over 200 or mime over 120 chars → `22023 KYC_FILE_INVALID` (new hint).
  - A path containing `..` is also `KYC_PATH_INVALID`.
  - The same-path retry check runs **before** the slot rules (step 6), so a retry still gets the
    hint-less `23505` rather than `KYC_DOCUMENT_EXISTS`.
  - Registrations of the same student and type are serialized with an advisory lock.
  - The OTHER limit counts live, non-REJECTED documents (REJECTED ones are superseded by the call).
- **RLS tests:**
  - Own student → allowed.
  - Another student's id → `KYC_FORBIDDEN`.
  - Wrong path prefix → invalid.
  - Superseding removes only same-type REJECTED documents.

### B10: `fn_discard_own_failed_complaint`, RPC and storage policy

- **Signature:** `fn_discard_own_failed_complaint(p_complaint_id uuid) RETURNS jsonb`.
  SECURITY DEFINER. Grant: authenticated.
- **Ports:** `discardFailedComplaint` (`student.functions.ts`).
- **Logic:**
  1. Check `uid`, then lock the complaint (`deleted_at is null`). If there is none, return
     `{discarded:false, reason:'not_found'}`. This is idempotent, so not an error.
  2. Require `created_by = uid`, and either `is_owning_student(uid, student_id)` (student) or
     `is_guardian_of_student(uid, student_id)` (parent, for B14). Otherwise `42501 COMPLAINT_FORBIDDEN`.
  3. Require `created_at > now() - interval '10 minutes'`; otherwise `23514 COMPLAINT_TOO_OLD`
     (`'Complaint is too old to discard'`).
  4. If a live `documents` row exists with `owner_type='COMPLAINT' and owner_id=p_complaint_id`, return
     `{discarded:false, reason:'has_attachments'}`.
  5. Soft-delete: `deleted_at=now()`, `deleted_by=uid`.
     - `fn_complaints_guard_self_update` blocks `deleted_at` changes for students even inside
       SECURITY DEFINER, because it reads `auth.uid()`.
     - So the migration amends that guard: skip the check when
       `current_setting('hostylia.discard_complaint_id', true) = NEW.id::text`.
     - The RPC sets it with `set_config('hostylia.discard_complaint_id', p_complaint_id::text, true)`
       before the update.
  6. Return `{ "discarded": true }`.
- **New storage policy:** `"complaint-media creator delete recent"`, DELETE on `storage.objects`.
  - Conditions: `bucket_id='complaint-media'`, and the complaint in path segment 3 has
    `created_by = auth.uid()` and `created_at > now() - 10 min`.
  - Effect: mobile removes an uploaded object itself before calling the RPC, so nothing is orphaned.
    Web used the service role for this.
- **Mobile order** when photo 1 fails:
  1. remove the uploaded object, if one was uploaded;
  2. call the RPC;
  3. show the error.

  Photos 2–3 failing keeps the complaint (web parity).
- **Implemented (amended during implementation)** in `20261208090800_fn_discard_own_failed_complaint.sql`:
  - **Return shape:** every result carries `storage_paths` (jsonb array of object names). On
    `{discarded:true, storage_paths:[…]}` they are the objects still in the complaint folder
    (`{tenant}/{property}/{complaint}/`); mobile removes them with `storage.from('complaint-media').remove(paths)`
    (same policy as below). Otherwise `[]`. SQL never deletes storage objects.
  - **New reason** `has_comments`: a complaint that already has a `complaint_comments` row is kept
    (`{discarded:false, reason:'has_comments'}`), checked after `has_attachments`.
  - **Guard amendment:** the bypass also requires `OLD.created_by = auth.uid()`,
    `OLD.created_at > now() - 10 min`, `OLD.deleted_at is null` and `NEW.deleted_at is not null`, and it
    only unlocks `deleted_at` / `deleted_by`. The guard now also locks `deleted_by` for students and
    parents (it did not before).
  - **Storage policies:** both call the new helper
    `can_delete_own_recent_complaint_media(_user_id uuid, _object_name text)` (SECURITY DEFINER, STABLE,
    grant: authenticated). Besides the creator / 10-minute rule it requires that **no live `documents`
    row references the object**, so a registered photo cannot be removed this way.
    - `"complaint-media creator delete recent"` (DELETE), as specified.
    - `"complaint-media creator read recent"` (SELECT, new): the same objects are readable by their
      creator. The storage API deletes with `RETURNING`, which also needs a SELECT policy; the existing
      student read policy stops matching once the complaint is soft-deleted, and parents have none
      before B14. Without it, removing leftovers after the RPC would silently do nothing.
- **RLS tests:** see the scenario list below.

**RLS test scenarios:**

- **Allowed:** the creating student or parent, within 10 minutes and with no attachments.
- **Denied:** another student; after 10 minutes; a complaint created by staff.
- **Storage delete:** another user's object → denied.

### B12: `record-cash-payment`, EF and RPC (+ `generate-receipt` access)

#### Migration

- Add column `payments.client_request_id uuid` (nullable) and
  `create unique index uniq_payments_tenant_client_request on payments(tenant_id, client_request_id) where client_request_id is not null`.
  This is the same pattern as `invoices.client_request_id`.
- **New RPC:**
  `fn_record_cash_payment(p_request_id uuid, p_invoice_id uuid, p_mode text, p_amount_paise bigint, p_offline_reference text DEFAULT NULL, p_cheque_date date DEFAULT NULL, p_notes text DEFAULT NULL) RETURNS jsonb`.
  SECURITY DEFINER. Grant: authenticated.
- **RPC logic:**
  1. Check `uid` and `p_request_id` is not null (`22023 IDEMPOTENCY_KEY_INVALID`).
  2. `p_mode in ('CASH','CHEQUE','BANK_TRANSFER','UPI','OTHER')`; otherwise `22023 PAYMENT_MODE_INVALID`.
  3. *(review 2026-12-07)* **Authorize first:** the invoice must exist in a tenant where the caller has
     an active role (`P0002 INVOICE_NOT_FOUND` otherwise) and `can_create_payments(uid, tenant,
     property)` must hold (`42501 PAYMENT_FORBIDDEN`), before any stored state is read, a replay
     included.
  3b. Take `pg_advisory_xact_lock(hashtextextended('cash-payment:'||p_request_id, 0))`.
  4. **Replay:** find a payment with `tenant_id = <invoice tenant>` and `client_request_id = p_request_id`.
     - If it was recorded by another user, or its `invoice_id`, `amount_paise` or `mode` differ from the
       call: `23505 IDEMPOTENCY_KEY_REUSED`.
     - Otherwise return it with `replayed: true`.
  4a. *(as implemented)* The "not found" in step 3 covers a missing invoice and one in a tenant where
     the caller has no active role (`has_any_tenant_role`), so a cross-tenant invoice is "not found",
     never "forbidden". Empty / whitespace `p_offline_reference` / `p_notes` become `NULL`
     (web `|| null` parity); over 120 / 500 chars: `22023 PAYMENT_REFERENCE_INVALID` /
     `PAYMENT_NOTES_INVALID` (the EF's Zod check catches these first, as `400 VALIDATION_FAILED`).
  5. Call `record_manual_payment(p_invoice_id, p_mode, p_amount_paise, p_offline_reference, p_cheque_date, p_notes)`.
     It is existing code: it checks `can_create_payments` and activates the allocation. Its messages are
     unchanged, and this RPC adds hints by re-raising:

| Existing message | Hint |
|---|---|
| `'Not authenticated'` | `NOT_AUTHENTICATED` |
| `'Amount must be greater than 0'` | `PAYMENT_AMOUNT_INVALID` |
| `'Invoice not found'` | `INVOICE_NOT_FOUND` |
| `'Only finance staff may record payments'` | `PAYMENT_FORBIDDEN` |
| `'Cannot record a payment against a % invoice'` | `INVOICE_NOT_PAYABLE` |
| `'Amount exceeds outstanding balance (% INR)'` | `AMOUNT_EXCEEDS_BALANCE` |

  6. `UPDATE payments SET client_request_id = p_request_id WHERE id = v_pay.id`.
  7. Insert into `audit_logs`:
     - `action 'MANUAL_PAYMENT_RECORDED'`, `entity_type 'payments'`, `actor_user_id uid`;
     - `after_data {invoice_id, amount_paise, mode, payment_number, offline_reference, client_request_id, channel:'mobile'}`.

     This is the same action web `recordManualPayment` writes.
  8. Return:

     ```json
     { "payment_id": "uuid", "payment_number": "…", "amount_paise": 0, "invoice_id": "uuid",
       "student_id": "uuid", "replayed": false }
     ```

#### Edge Function `record-cash-payment`

- `verify_jwt = true`. Who may call: anyone `can_create_payments` allows. That is HOSTEL_ADMIN, ACCOUNTANT,
  and a WARDEN only when the Hostel Admin turns on Cash collection (`payments_create`, which requires
  `invoices_view`; both off by default — PRM1 amendment, owner decision 2026-12-09). The RPC enforces
  this. Scope is the property, not the block (`has_finance_permission` ignores `block_id`).
- **Request:**

  ```json
  { "invoice_id": "uuid", "mode": "CASH|CHEQUE|BANK_TRANSFER|UPI|OTHER",
    "amount_paise": "int ≥ 1", "offline_reference": "string ≤120?",
    "cheque_date": "YYYY-MM-DD?", "notes": "string ≤500?", "idempotency_key": "uuid" }
  ```

- **Rate limit:** `cash-payment:{uid}`, 60 per 600 s.
- **Flow:**
  1. Call the RPC with the user JWT.
  2. If not replayed, generate the receipt through the same core `generate-receipt` uses
     (`supabase/functions/_shared/receipt.ts` → `generateReceipt`, service-role client, run only after
     the RPC proved the caller may record payments on this invoice). *(As implemented: a direct call
     instead of an HTTP invoke of `generate-receipt`; same observable result.)*
     - This is web parity: it stores the receipt document and sends the `PAYMENT_RECEIPT` notifications.
     - The result becomes `receipt.status` `generated` or `failed`. A receipt failure never undoes the
       payment.
     - There is no `paid_at` input: `record_manual_payment` stamps `paid_at = now()` (web parity).
  3. If replayed, `receipt.status` is `exists` when a `documents` row with `owner_type='RECEIPT'` and
     `owner_id=payment_id` exists. *(Review 2026-12-07)* When the lookup succeeds and there is none (the
     first call committed the payment but stopped before the receipt), the receipt is generated now
     exactly as in step 2 (`generated` / `failed`), because mobile cannot call `generate-receipt`.
     `missing` only when the lookup itself failed.
- **200:**

  ```json
  { "ok": true, "payment_id": "…", "payment_number": "…", "amount_paise": 0, "replayed": false,
    "receipt": { "status": "generated|exists|failed|missing", "path": "…|null" } }
  ```

**Errors:**

| Status | code |
|---|---|
| 403 | `PAYMENT_FORBIDDEN` |
| 404 | `INVOICE_NOT_FOUND` |
| 409 | `INVOICE_NOT_PAYABLE`, `IDEMPOTENCY_KEY_REUSED` |
| 422 | `AMOUNT_EXCEEDS_BALANCE`, `PAYMENT_AMOUNT_INVALID`, `PAYMENT_MODE_INVALID` |

Plus the common codes.

- **No optimistic updates:** after success, mobile invalidates the invoice and payment queries (plan §3).
- **`generate-receipt` access (edit):** in `receiptAccess`, before the final 403, allow
  `can_create_payments(uid, pay.tenant_id, pay.property_id) = true`. Today wardens with `payments_create`
  get a silent 403.
  - *(PRM1 amendment, 2026-12-09)* `payments_view` is never a Warden key, so for a Warden with Cash
    collection this fallback is the normal path, not an edge case.
  - *(As implemented)* A warden with `payments_create` but without `payments_view` cannot see the
    payment under RLS, so the RLS read alone would 404. Only in that case the payment's tenant/property
    is read with the service role, and access is granted when `can_create_payments` holds; everyone else
    still gets the same `404 Payment not found`.
  - *(PRM1 fix, 2026-12-09)* That fallback now also reads `recorded_by` and grants access only when it
    is the caller. A Warden with Cash collection can no longer re-render (and re-send the receipt
    notifications for) online payments or payments other staff recorded. The stored receipt files follow
    the same rule (storage `receipts_finance_select`, see PRM1).
  - The access check and the generation core moved to `supabase/functions/_shared/receipt.ts`.
  - Receipt notifications (both callers): guardians with `deleted_at` set are skipped, and the in-app
    row goes to a guardian only when `portal_access_enabled` is true on both the guardian and the link
    (WhatsApp / email delivery unchanged).
- **Mobile never calls `generate-receipt` directly** (V17). Mobile renders receipts on the device.
- **RLS tests:**
  - A warden without `payments_create` → forbidden.
  - A warden with it → allowed.
  - Cross-tenant invoice → not found.
  - The same key twice → one payment.
  - The same key with a different amount → `IDEMPOTENCY_KEY_REUSED`.
  - The same key replayed after `payments_create` was withdrawn → `PAYMENT_FORBIDDEN`.

### B17: Guardian lookup fix (`razorpay-create-order`, `generate-receipt`), EF fix

- **Problem:** both functions find "the" guardian by `profile_id` with `.maybeSingle()`
  (`razorpay-create-order`) or `.limit(1)` (`generate-receipt`). A parent who has guardian rows in
  several tenants is refused or checked against the wrong row. `razorpay-create-order` also ignores
  `guardians.deleted_at` and `guardians.portal_access_enabled`.
- **Fix, in both functions:**
  - select **all** guardians with `profile_id = uid`, `deleted_at is null`, `portal_access_enabled = true`
    and `tenant_id = <invoice or payment tenant>`;
  - allow when any of them has a `student_guardians` link to the student with `unlinked_at is null`,
    `portal_access_enabled = true` and `can_pay_fees = true`.
- **Observable:**
  - Multi-tenant parents can pay and get receipts.
  - Deleted or portal-disabled guardians get `403 { error: "Forbidden" }`.
- **No request or response shape change.** These existing functions keep their `{ error }` envelope.
- **`razorpay-create-order` response (existing, for reference):**
  - normal: `{ order_id, key_id, amount, currency, payment_order_id, … }`;
  - simulation mode: `{ simulated: true, payment_id, payment_number, amount_paise, currency }`. Mobile
    must handle the missing `order_id` in test builds (breakage #9, D11).
- **Tests:**
  - A guardian in two tenants pays in either.
  - A deleted guardian → 403.
  - A guardian with `can_pay_fees=false` → 403.

### B7: `publish-notice`, EF (+ publish-now SQL)

#### Migration

- Add `notices.client_request_id uuid` and
  `unique index uniq_notices_tenant_client_request on notices(tenant_id, client_request_id) where client_request_id is not null`.
- Refactor the per-notice body of `fn_publish_scheduled_notices` into
  `fn_fanout_notice(p_notice_id uuid) RETURNS jsonb`. It is SECURITY DEFINER, grant service_role only, and
  returns `{in_app, sms, whatsapp, email}` counts.
  - `fn_publish_scheduled_notices` keeps its schedule and its behaviour, and calls it per due notice.
- Add `fn_publish_notice_now(p_notice_id uuid) RETURNS jsonb` (grant: service_role only):
  - if the notice is `SCHEDULED` and `publish_at <= now()`: set `PUBLISHED`, `published_at=now()`, then
    fan out;
  - otherwise return `{published:false}`.
- **Payload change (additive)** for every `NOTICE_BROADCAST` in-app row from either path:
  `{ title, body, notice_id, priority, category, audience_type }`. The `audience` key is the recipient's
  role (`STUDENT|PARENT|WARDEN|ACCOUNTANT|ADMIN`).

**Amended (Phase 6 audit, 2026-12-08), `fn_fanout_notice`:** STUDENT and PARENT rows also carry
`student_id` (a parent's: one linked resident child of the property, by name then id), and a parent's
IN_APP row also needs `guardians.portal_access_enabled`. SMS / WhatsApp / email recipients are unchanged
(§1.5).

#### Edge Function `publish-notice`

- `verify_jwt = true`.
- **Ports:** `notice.functions.ts` (`publishNotice`, `editNotice`, `archiveNotice`, `restoreNotice`,
  `cancelNotice`, `deleteNotice`, `getNoticeChannelAvailability`) and `notice-audience.functions.ts`
  (`listNoticeAudienceBlocks`, `searchNoticeAudienceStudents`, `previewNoticeAudience`).
- **Validation:** the same Zod rules and messages as those files.
- **Writes to `notices`:** through the user-JWT client, so the RLS insert and update policies stay the
  boundary.
- **Service role is used only for:**
  - property-in-tenant checks;
  - audience resolution;
  - `notice_recipients` replacement (as web);
  - `fn_publish_notice_now`.
- **Rate limit:** `notice-write:{uid}`, 30 per 600 s, for `publish` and `edit` only.

**Actions**: `{ "action": … }` plus the fields below.

| action | Request fields | 200 response |
|---|---|---|
| `publish` | `tenant_id`, `property_id`, `title`(3–200), `body`(3–4000), `priority` NORMAL\|IMPORTANT\|URGENT (default NORMAL), `category` GENERAL\|MESS\|MAINTENANCE\|ACADEMIC\|FACILITIES\|EVENT\|EMERGENCY (default GENERAL), `audience_type` ALL\|STUDENTS\|PARENTS\|WARDENS\|ACCOUNTANTS\|CUSTOM (default ALL), `channels` ⊆ IN_APP,SMS,WHATSAPP,EMAIL (IN_APP always added), `publish_now` (default true), `publish_at?` ISO (required and in the future when `publish_now=false`), `expires_at?` ISO\|null, `custom_student_ids?` uuid[] ≤1000, `custom_block_ids?` uuid[] ≤100, `idempotency_key` uuid | `{ ok, notice_id, status: "PUBLISHED"\|"SCHEDULED", replayed, recipient_count: int\|null (CUSTOM only), delivered: {in_app, sms, whatsapp, email}\|null }` |
| `edit` | `notice_id`, `title`, `body`, `priority`, `category?`, `audience_type?`, `custom_recipients?` {`student_ids`, `block_ids`}, `channels?`, `publish_now?`, `publish_at?`, `expires_at?` (undefined = unchanged, null = none) | `{ ok, recipient_count: int\|null, published_now: boolean }` |
| `archive` | `notice_id` | `{ ok, archived_as: "CANCELLED"\|"EXPIRED" }` |
| `restore` | `notice_id`, `expires_at?` ISO\|null, `publish_at?` ISO | `{ ok, restored_to: "PUBLISHED"\|"SCHEDULED" }` |
| `cancel` | `notice_id` | `{ ok }` |
| `delete` | `notice_id` | `{ ok }` |
| `audience_blocks` | `tenant_id`, `property_id` | `{ ok, blocks: [{ id, name, student_count }] }` |
| `audience_search` | `tenant_id`, `property_id`, `q` (≤100) | `{ ok, students: [{ id, full_name, admission_number, block_id, block_name }] }` (max 20; no phone, email or profile id) |
| `audience_preview` | `tenant_id`, `property_id`, `student_ids`, `block_ids` | `{ ok, count, individual, from_blocks, duplicates }` |
| `channel_availability` | `tenant_id` | `{ ok, channels: { IN_APP\|SMS\|WHATSAPP\|EMAIL: { available, reason } } }` |

**Publish flow:**

1. Validate and authorize: `can_manage_notices(uid, tenant, property)`, and the property must belong to
   the tenant.
2. Check channels against `send-notification`'s `provider_status`, using the internal secret (web
   `loadChannelAvailability`).
3. Replay check on `(tenant_id, client_request_id)`.
4. Insert with the user client:
   - `status='DRAFT'` when CUSTOM;
   - otherwise `SCHEDULED` with `publish_at = publish_now ? now() : publish_at`.
5. For CUSTOM: insert the recipients, then update the row to `SCHEDULED`. The status goes last, so the
   cron never sees a half-written list.
6. If `publish_now`: call `fn_publish_notice_now` and return `status:'PUBLISHED'` with the counts.
   Otherwise return `SCHEDULED`; the 5-minute cron delivers it.

**Phase rules (edit, archive, restore, cancel, delete)** are exactly web's:

| Phase | Statuses | What can change |
|---|---|---|
| SCHEDULED | DRAFT/SCHEDULED, not expired | everything |
| ACTIVE | PUBLISHED, not expired | wording, category, priority, expiry |
| ARCHIVED | EXPIRED/CANCELLED, or past `expires_at` | wording, category, priority. Restore only. |

On `edit` with `publish_now: true`, the EF calls `fn_publish_notice_now` after the update. Web waits for
the cron instead.

**Errors:**

| Status | code | Web message source |
|---|---|---|
| 403 | `NOTICE_FORBIDDEN` | "You do not have permission to send notices for this property" / "…manage notices" |
| 404 | `NOTICE_NOT_FOUND` | "Notice not found" |
| 409 | `NOTICE_PHASE_LOCKED` | "This notice has already been sent, so its audience, channels and publish time can no longer change." / "This notice is archived. …" |
| 409 | `NOTICE_ALREADY_ARCHIVED`, `NOTICE_NOT_ARCHIVED`, `NOTICE_NOT_RESTORABLE` | archive/restore messages |
| 409 | `NOTICE_CHANGED` | "This notice could not be updated. It may have changed in the meantime, or you may not have permission to edit it." |
| 422 | `NOTICE_CHANNEL_UNAVAILABLE` | "Cannot send via … Deselect … or ask your administrator to configure the provider." |
| 422 | `NOTICE_NO_RECIPIENTS`, `NOTICE_AUDIENCE_INVALID` | audience messages |
| 422 | `NOTICE_TIME_INVALID` | expiry and schedule messages |

- **Idempotency:** `publish` uses `idempotency_key` → `notices.client_request_id`. The other actions are
  guarded by state (a repeat gets a 409 phase code; mobile treats `NOTICE_ALREADY_ARCHIVED` after an
  archive retry as success).
- **RLS tests:**
  - A warden with `notices` permission publishes → allowed.
  - A warden with `notices:false` → forbidden.
  - A non-author warden edits → `NOTICE_CHANGED`.
  - The admin edits any → allowed.
  - Cross-tenant property → forbidden.

**Implementation notes (backend lane, 2026-12-07; clarifications only, no shape change):**

- `publish` with `publish_now=false`: a missing `publish_at` gives `422 NOTICE_TIME_INVALID`
  "Choose a future time to send this notice"; a past one gives "The schedule time must be in the future".
- `publish` checks `can_manage_notices` for every audience. A property outside the tenant gives
  `403 NOTICE_FORBIDDEN` "Property not found for this account".
- **Replay:** the same `idempotency_key` with a different `property_id`, `title`, `body` or
  `audience_type` gives `409 IDEMPOTENCY_KEY_REUSED`. A replay reports `status` `PUBLISHED` for a notice
  that went out (even if it has expired since) and `SCHEDULED` for one not sent yet; `delivered` is
  `null`. A notice cancelled since the original request gives `409 NOTICE_CHANGED`. A CUSTOM notice
  left in `DRAFT` by an interrupted attempt is finished by the replay.
- If saving a CUSTOM recipient list fails, the notice is cancelled, its `client_request_id` is cleared
  (so a retry with the same key creates a fresh notice) and the response is
  `500 INTERNAL` "Could not save the recipient list, so the notice was not sent. Please try again."
- If `fn_publish_notice_now` is missing or fails, the notice stays `SCHEDULED` with
  `publish_at <= now()`, the response is `status: "SCHEDULED"`, and the 5-minute cron delivers it. Mobile
  shows "Goes out within 5 minutes" for `SCHEDULED` after `publish_now=true`.
- **`fn_publish_notice_now` return shape the EF reads:** `{ "published": boolean, "in_app": int,
  "sms": int, "whatsapp": int, "email": int }`. The counts may also be nested under `delivered`. If the
  counts do not parse, `delivered` is `null`.
- `channel_availability` (and the channel check on `publish`/`edit`) calls
  `_shared/provider-status.ts` `channelAvailability('notice_broadcast')` directly. That is the same function
  that `send-notification`'s `provider_status` action returns, with the same project secrets, so there is
  no internal-secret round trip.
- Web writes no audit row for notices; neither does the EF.
- **Migration (implemented, review 2026-12-07)** `20261208091000_notice_publish_now.sql`:
  - `fn_publish_notice_now` returns `{ published, status, in_app, sms, whatsapp, email }` (counts at the
    top level). `published:false` carries the notice's current `status` (`null` when the id does not
    exist); a due notice that is already past `expires_at` goes to `EXPIRED` (cron rule) and returns
    `published:false, status:'EXPIRED'`.
  - `fn_fanout_notice` only fans out a `PUBLISHED`, non-deleted notice (zero counts otherwise).
    `in_app` counts rows actually inserted (a duplicate idempotency key counts 0); `sms` / `whatsapp` /
    `email` count dispatch requests.
  - `audience` on staff rows: `ADMIN` (HOSTEL_ADMIN) > `WARDEN` > `ACCOUNTANT` when one person holds
    several matching roles; staff with `revoked_at` set are skipped.
  - The cron (`fn_publish_scheduled_notices`) locks due rows with `FOR UPDATE SKIP LOCKED` and fans out
    only when its `SCHEDULED → PUBLISHED` update happened, so publish-now and the cron never both fan
    out one notice.

### B8: `open-parent-chat`, EF (+ chat message notification trigger)

#### Edge Function

- `verify_jwt = true`.
- **Ports:** `openParentWardenConversation` (`messaging.functions.ts`), **without** reading the student
  through RLS. The web read needed `can_view_child_profile`; the plan drops that dependency.
- **Request:** `{ "student_id": "uuid" }`.
- **Rate limit:** `open-chat:{uid}`, 30 per 600 s.
- **Flow:** service role, after the link check.
  1. **Link check.** A `student_guardians` row must exist for `student_id` with:
     - `unlinked_at is null`, `sg.portal_access_enabled`;
     - a guardian with `profile_id = uid`, `deleted_at is null` and `portal_access_enabled`.

     Otherwise `403 CHAT_NOT_LINKED`.
  2. The student must be live; otherwise `404 STUDENT_NOT_FOUND`.
  3. Find the OPEN `PARENT_WARDEN` conversation for `(tenant, property, student)`. If there is none,
     insert one (`subject 'Chat about {student name}'`, `created_by uid`).
     - On `23505` from `conversations_open_parent_warden_per_student_uidx`, re-select. That index already
       exists.
  4. Upsert the caller as participant `PARENT`.
  5. Upsert every active `WARDEN` with `property_id is null` or equal as `WARDEN` (ignore duplicates).
- **200:** `{ "ok": true, "conversation_id": "uuid", "created": boolean, "warden_count": int }`.
  `warden_count = 0` is not an error; mobile shows "No warden assigned yet".
- **Implementation notes (backend lane, 2026-12-07):**
  - "Active" warden means `is_active = true` and `revoked_at is null` (web does not check
    `revoked_at`). `warden_count` counts distinct wardens.
  - The student must be in the link's tenant; otherwise `404 STUDENT_NOT_FOUND`.
  - Hostel Admins are not added as participants (web does not add them). They read every conversation
    through `conversations_admin_manage`.
  - Web has no warden-initiated "open chat for a student" path, so the EF has none. A warden sees
    conversations created by parents (participant row added by this EF).
  - Errors other than the ones above give `500 INTERNAL`.
- **Idempotency:** natural (find-or-create plus the unique index).
- **After opening:** sending a message and marking it read are direct RLS, as today:
  - insert into `messages` with `sender_user_id = uid`, `message_type 'TEXT'`, body 1–4000;
  - update own `conversation_participants.last_read_at`.

#### Trigger (needed for Phase 6 parent and warden chat push)

- **Trigger:** `trg_messages_notify`, `AFTER INSERT ON messages`. SECURITY DEFINER.
- **Recipients:** `conversation_participants` of the conversation with `left_at is null` and
  `user_id <> NEW.sender_user_id`.
- **Row:** `event_type` `CHAT_MESSAGE`, `template_key` `chat_message`,
  `idempotency_key` `chat_message:{message_id}:{recipient}`.
- **Payload:**
  - `title`: the sender's `profiles.full_name`; for a staff sender, "{name} (Warden)".
  - `body`: the first 120 chars of the message body, or "Sent an attachment".
  - `audience`: the recipient's participant role, with `HOSTEL_ADMIN` mapped to `ADMIN`.
  - `conversation_id`, `message_id`, `student_id` (the conversation's), `conversation_type`.
- **Privacy:** the preview appears in the bell and in push. This is accepted for chat; the owner can veto
  it.
- **Implemented (review 2026-12-07)** in `20261208091100_chat_message_notifications.sql`
  (`fn_notify_chat_message`, exception-safe: a notification failure never fails the message insert):
  - staff title suffix: `(Warden)` for WARDEN, `(Admin)` for HOSTEL_ADMIN / SUPER_ADMIN senders; a sender
    with no profile name gets "New message";
  - `audience`: the participant role, HOSTEL_ADMIN / SUPER_ADMIN mapped to `ADMIN`;
  - `SYSTEM` messages and soft-deleted rows are not notified;
  - capability key `B8` is inserted by this migration (mobile may now gate chat push on it).
- **Amended (Phase 6 audit, 2026-12-08):** each recipient is re-checked at send time. A `PARENT`
  participant needs a live link to the conversation's student (`unlinked_at is null`, both portal
  switches, guardian not deleted); a `WARDEN` / `HOSTEL_ADMIN` participant needs an active, unrevoked
  assignment of that role in the tenant (property null or equal). Others are unchanged. Tests: an unlinked
  parent, a portal-disabled parent and a revoked warden get nothing.

**RLS tests:**

- **Allowed:** a linked parent opens the chat.
- **Denied:** an unlinked parent; a parent with `portal_access_enabled=false`; a cross-tenant parent.
- **Allowed without the old flag:** a parent with `can_view_child_profile=false` can still open the chat.
- **Trigger:** the sender gets no notification; participants who have left get none.

### B11: `fn_update_student_details`, `fn_update_guardian_details`, RPCs

Phone rule for both functions:

- Normalize: a bare 10 digits → `+91` + digits; a value starting with `+` is kept; any other digits → `+`
  + digits. This is web `normalizeIndianPhone`.
- The result must match `^\+[1-9][0-9]{7,14}$`; otherwise `22023 PHONE_INVALID`.

#### `fn_update_student_details`

- **Signature:**

  ```sql
  fn_update_student_details(p_student_id uuid, p_full_name text, p_phone text, p_email text,
    p_date_of_birth date, p_gender text, p_academic_institute text, p_course_name text,
    p_academic_year text, p_admission_number text DEFAULT NULL) RETURNS jsonb
  ```

  SECURITY DEFINER. Grant: authenticated.
- **Ports:** the student half of `updateStudentDetails` (`student-admin.functions.ts`) and the
  warden block-scope rule from `updateStudentProfile`.
- **Full-replace semantics:** every field is sent; null or empty clears an optional field.
  `p_admission_number` null or blank keeps the current value; otherwise it is uppercased.
- **Authorization:** `is_hostel_admin(uid, tenant, property)`, or `can_edit_students(uid, tenant, property)`
  combined with `warden_can_write_scope(uid, tenant, property, <block of the student's open allocation, or null>)`.
  Otherwise `42501 STUDENT_EDIT_FORBIDDEN`.
- **Validation** (each failure is `22023`):

| Field | Rule | Hint |
|---|---|---|
| `p_full_name` | 2–120 after trim | `NAME_INVALID` |
| `p_phone` | phone rule above | `PHONE_INVALID` |
| `p_email` | basic `^[^@\s]+@[^@\s]+\.[^@\s]+$`, ≤255 | `EMAIL_INVALID` |
| `p_gender` | `MALE`, `FEMALE`, `OTHER` or null | `GENDER_INVALID` |
| `p_academic_institute`, `p_course_name` | ≤160 | `TEXT_TOO_LONG` |
| `p_academic_year` | ≤40 | `TEXT_TOO_LONG` |

- **Uniqueness:** `fn_student_identity_taken` does not exclude the student itself, so implement the
  check inline, excluding `p_student_id`:
  - phone taken by another live student in the tenant → `23505 STUDENT_PHONE_TAKEN`;
  - email taken → `23505 STUDENT_EMAIL_TAKEN`;
  - admission number taken in the property → `23505 ADMISSION_NUMBER_TAKEN`.

  The existing trigger `fn_students_identity_unique_guard` (`'Student already registered with this phone number.'`)
  stays as the concurrency backstop.
- **Other errors:** archived (`deleted_at` set) → `23514 STUDENT_ARCHIVED`; missing →
  `P0002 STUDENT_NOT_FOUND`.
- **Audit:** `STUDENT_PROFILE_UPDATED` (`entity_type 'students'`) with only the changed fields in
  `before_data` and `after_data`. There is no audit row when nothing changed.
- **Returns** `{ "student_id": "uuid", "changed": ["phone", …] }`.

#### `fn_update_guardian_details`

- **Signature:**

  ```sql
  fn_update_guardian_details(p_student_id uuid, p_guardian_id uuid, p_full_name text, p_phone text,
    p_email text, p_occupation text, p_address jsonb, p_relationship text DEFAULT NULL) RETURNS jsonb
  ```

  SECURITY DEFINER. Grant: authenticated.
- **Ports:** `updateGuardianDetails` and `updateGuardianPhone` (`guardian.functions.ts`).
- **Authorization:** `is_hostel_admin(uid, tenant, student.property_id)` or
  `warden_can_write_scope(uid, tenant, property, NULL)`. Otherwise `42501 GUARDIAN_EDIT_FORBIDDEN`.
  - *(Review 2026-12-07, stricter than web)* The same test must also pass for the property of **every**
    live `student_guardians` link of the guardian. Otherwise
    `42501 GUARDIAN_SCOPE_FORBIDDEN` ("This guardian is also linked to a student outside your
    properties. Ask a hostel admin to edit them."). Guardians are tenant-scoped and `fn_post_login_link`
    links a parent by verified phone, so a phone edit must not reach links outside the editor's scope.
    Mobile shows the message and offers "Continue on web".
- **Link:** a live `student_guardians (p_student_id, p_guardian_id)` row must exist; otherwise
  `P0002 GUARDIAN_NOT_LINKED`.
- **Validation:**

| Field | Rule |
|---|---|
| name | 2–80 |
| phone | phone rule |
| email | as above |
| `p_occupation` | ≤120 |
| `p_address` | keys `line1` (≤200), `city` (≤80), `state` (≤80), `pincode` (empty or exactly 6 digits); unknown keys → `22023 ADDRESS_INVALID` |
| `p_relationship` | when given, 2–60; updates `student_guardians.relationship` |

- **Uniqueness:** another live guardian in the same tenant with the same `normalize_phone` →
  `23505 GUARDIAN_PHONE_TAKEN`. Message: "Another guardian already uses this number. Link that guardian
  instead (web)."
- **Warning:** if the guardian has a `profile_id` and the phone changed, the response includes
  `warnings: ['PORTAL_LOGIN_PHONE_UNCHANGED']`. The parent's login phone is the auth phone, which this RPC
  does not change. Mobile shows an info toast.
- **Audit:** `GUARDIAN_DETAILS_UPDATED` (`entity_type 'guardians'`), with before and after including the
  relationship.
- **Returns** `{ "guardian_id": "uuid", "changed": [...], "warnings": [...] }`.
- **Out of scope:** creating or linking a primary guardian (web-only, plan §9).

**Implemented (amended during implementation)** in `20261208091200_update_student_guardian_details.sql`:

- Phone rule lives in the new helper `fn_normalize_e164_phone(text)` (IMMUTABLE, not SECURITY DEFINER,
  grant: authenticated). A blank student phone clears it; the guardian phone is required.
- **Student:** the row is locked first. A missing student is `P0002 STUDENT_NOT_FOUND`; authorization is
  checked **before** the archived check, so `STUDENT_ARCHIVED` is only seen by someone allowed to edit.
  `p_gender` is uppercased. New hint `22023 ADMISSION_NUMBER_INVALID`: same rule as web
  `admissionNumberField` (`^[A-Za-z0-9][A-Za-z0-9\-/_.]*$`, ≤40, checked after uppercasing). Uniqueness
  is only checked when the value changes (normalized phone, lower-cased email, admission ID). A
  concurrent duplicate caught by the trigger / unique index is re-raised with the same `*_TAKEN` hints.
  The audit row's `metadata` is `{channel:'mobile'}`.
- **Guardian:** a missing student is `P0002 STUDENT_NOT_FOUND`; the guardian must also be live
  (`deleted_at is null`) and in the student's tenant, otherwise `GUARDIAN_NOT_LINKED`. Hints for the
  validation table: name → `NAME_INVALID`, phone → `PHONE_INVALID`, email → `EMAIL_INVALID`,
  occupation → `TEXT_TOO_LONG`, relationship → `RELATIONSHIP_INVALID` (new), address →
  `ADDRESS_INVALID`. Address values must be JSON strings or null; they are stored trimmed, and
  `p_address` null clears the address. The audit row holds only the changed fields (no row when nothing
  changed), with `metadata {student_id, channel:'mobile'}`.

**RLS tests (both):** see the scenario list below.

- **Allowed:** the admin; an in-scope warden.
- **Denied:** a warden of another block (student edit); an accountant; a cross-tenant caller; a student;
  a parent; a warden editing a guardian who is also linked to a student outside their scope
  (`GUARDIAN_SCOPE_FORBIDDEN`).
- **Uniqueness:** a duplicate phone gives the `*_TAKEN` hint.

### B14: Complaint photos (web UI and migration)

**Web UI:** a photo viewer in the staff complaint sheet. It uses the existing storage policy
`"complaint-media staff read"` and signed URLs (60 s). There is no backend surface.

**Migration.** New helper functions, SECURITY DEFINER, STABLE, grant: authenticated:

- `can_guardian_attach_complaint_document(_user_id uuid, _complaint_id uuid, _tenant_id uuid, _property_id uuid)`.
  The complaint must:
  - exist in that tenant and property, with `deleted_at is null` and `created_by = _user_id`;
  - satisfy `can_guardian_create_complaints(_user_id, student_id)`.
- `can_guardian_view_complaint_document(_user_id uuid, _complaint_id uuid, _tenant_id uuid)`. The
  complaint's student is linked to `_user_id` as guardian, with both portal flags,
  `g.deleted_at is null` and `sg.can_view_complaints = true`. This is the `"complaints parent read"` rule.

New policies:

| Table | Policy | Rule |
|---|---|---|
| `documents` | `"documents parent complaint insert"` (INSERT) | `owner_type='COMPLAINT' and storage_bucket='complaint-media' and created_by=auth.uid() and property_id is not null and storage_path like tenant/property/owner_id/% and document_type='PHOTO' and verification_status in ('NOT_REQUIRED','PENDING') and verified_by/verified_at/rejection_reason are null and status in ('UPLOADING','AVAILABLE') and deleted_at is null and mime_type in (image/jpeg, image/png, image/webp) and (size_bytes is null or <= 2097152) and can_guardian_attach_complaint_document(auth.uid(), owner_id, tenant_id, property_id)` (the photo-shape checks were added in review 2026-12-07) |
| `documents` | `"documents parent complaint read"` (SELECT) | `owner_type='COMPLAINT' and can_guardian_view_complaint_document(auth.uid(), owner_id, tenant_id)` |
| `storage.objects` | `"complaint-media parent insert own"` (INSERT) | `bucket_id='complaint-media'`, path segment 3 = a complaint matching segments 1 and 2 that passes `can_guardian_attach_complaint_document` |
| `storage.objects` | `"complaint-media parent read"` (SELECT) | `bucket_id='complaint-media'`, path segment 3 = a complaint passing `can_guardian_view_complaint_document` |

**Upload contract** (same as the student flow):

- **Bucket:** `complaint-media`. Up to 3 photos; JPG, PNG or WebP; at most 2 MB each.
- **Path:** `{tenant_id}/{property_id}/{complaint_id}/{epoch_ms}-{index}-{safe_name}`.
- **Then:** insert into `documents` with `owner_type 'COMPLAINT'`, `document_type 'PHOTO'`,
  `status 'AVAILABLE'`, `verification_status 'NOT_REQUIRED'` (direct RLS insert).
- **Rollback:** B10.

**RLS tests:**

- **Allowed:** a parent who created the complaint uploads and reads; a parent with
  `can_view_complaints` reads the student's own complaint photos.
- **Denied:** a parent of another child; `can_create_complaints=false` (no upload);
  `can_view_complaints=false` (no read); cross-tenant; a `VERIFIED` row, a non-`PHOTO` document type,
  or a non-image `mime_type`.

- **Implemented (amended during implementation)** in `20261208091300_parent_complaint_media.sql` and
  web `src/components/hostel/complaints/ComplaintPhotoGallery.tsx`:
  - **Web signed URLs are 300 s, not 60 s.** The staff gallery reuses the student detail hooks
    (`useComplaintAttachments`, `useComplaintAttachmentUrl`, `signComplaintAttachmentDownload`), which
    sign for 300 s and re-sign a minute before expiry; Download signs a fresh 60 s `download` URL on tap.
    The gallery shows in the admin and warden areas only: accountants have no `documents` /
    `complaint-media` read for complaints, so for them it would always look empty.
  - **Storage policies call object-name helpers**, mirroring B10's `can_delete_own_recent_complaint_media`:
    `can_guardian_attach_complaint_media(_user_id uuid, _object_name text)` and
    `can_guardian_view_complaint_media(_user_id uuid, _object_name text)` (SECURITY DEFINER, STABLE,
    grant: authenticated). They match folders 1–3 to a complaint as text (a malformed name is "no
    match", never a cast error) and delegate to the two helpers above. An inline `EXISTS` over
    `complaints` would run under the parent's own complaints RLS, which needs `can_view_complaints`, so a
    parent allowed to raise but not to view complaints could never upload.
  - **Parent uploads must sit directly in the complaint folder** (exactly 3 folders); deeper names are
    refused. Reads accept anything under the folder.
  - `can_guardian_view_complaint_document` also requires the complaint's `deleted_at is null`, so
    photos of a discarded complaint are not readable by parents (B10's creator read policy still covers
    rollback cleanup).
  - **Mobile note:** insert the `documents` row without `.select()` (PostgREST `return=minimal`). With
    `return=representation` the row must also pass a SELECT policy, which a parent with
    `can_view_complaints=false` does not have. The storage upload itself is covered for the first 10
    minutes by B10's `"complaint-media creator read recent"`.

### B15: Parent reads (migration and RPC)

#### Leave visibility

- **New policy** `"leave_requests_parent_read"`, SELECT on `leave_requests`. Rule: a
  `student_guardians` + `guardians` row exists for `leave_requests.student_id` with:
  - `sg.unlinked_at is null`, `sg.portal_access_enabled`, `g.portal_access_enabled`;
  - `g.deleted_at is null`, `g.profile_id = auth.uid()`;
  - `sg.can_view_attendance = true`.
- **Observable:** linked parents with attendance access read their child's leave requests, all statuses.
  Parents cannot write.

#### `fn_parent_hostel_contacts`

- **Signature:** `fn_parent_hostel_contacts(p_student_id uuid) RETURNS jsonb`. SECURITY DEFINER, STABLE.
  Grant: authenticated.
- **Authorization:** the caller is a linked, portal-enabled guardian of `p_student_id` (no extra flag;
  emergency contact is always allowed) or `is_owning_student`. Otherwise `42501 CONTACTS_FORBIDDEN`.
  Missing student → `P0002 STUDENT_NOT_FOUND`.
- **Returns:**

```json
{
  "property": { "id": "uuid", "name": "…", "phone": "…|null", "email": "…|null",
                "address": { "line1": "…", "line2": "…", "landmark": "…", "city": "…",
                             "state": "…", "postal_code": "…" },
                "timezone": "Asia/Kolkata" },
  "on_duty": [ { "name": "…", "phone": "…|null", "designation": "WARDEN",
                 "shift_name": "…|null", "shift_start": "HH:MM|null", "shift_end": "HH:MM|null",
                 "block_name": "…|null", "source": "ROSTER|ROLE" } ],
  "generated_at": "iso"
}
```

**`on_duty`** has at most 5 entries.

1. **ROSTER entries.** Take `property_staff` rows with:
   - `deleted_at is null`, `status='ACTIVE'`, `designation='WARDEN'`;
   - the student's property, and `block_id` null or the student's current allocation block;
   - a shift covering now in the property timezone, or no shift times. An overnight shift
     (`start > end`) covers `t >= start or t < end`.
   - no `property_staff_attendance` row for today (property-timezone date) with status `ABSENT` or
     `ON_LEAVE`.

   `phone` = `property_staff.phone`.
2. **ROLE entries**, only if step 1 finds none. Use active `WARDEN` role_assignments for the property and
   block, with names from `profiles`.
   - **`phone` is always null** for ROLE entries. Personal login phones are not exposed to parents; the
     app's Call button uses `property.phone`.
   - Owner decision: change this only deliberately.

**RLS tests:**

- **Allowed:** a linked parent reads leave and contacts.
- **Denied:** an unlinked parent; `can_view_attendance=false` (no leave rows; contacts still allowed);
  cross-tenant.

- **Implemented (amended during implementation)** in `20261208091400_parent_leave_read_and_contacts.sql`:
  - **Leave flag:** `student_guardians` has no leave-specific flag; `can_view_attendance` is used as
    specified (leave is an attendance fact; staff read leave through `can_view_attendance`). The policy
    also matches `sg.tenant_id = leave_requests.tenant_id`. Same inline shape as `att_parent_read`.
  - **Authorization before existence:** an unrelated caller gets `42501 CONTACTS_FORBIDDEN` for a real
    *and* an unknown student id (no existence oracle). `P0002 STUDENT_NOT_FOUND` is only returned to a
    linked guardian / the student when the student row is soft-deleted.
  - **On duty details:** a shift with `shift_start = shift_end` counts as 24 h. Current block comes from
    the newest allocation in `ACTIVE / NOTICE_GIVEN / MOVE_OUT_INSPECTION` (falling back to
    `PENDING_PAYMENT / PENDING_AGREEMENT`); no allocation → only property-wide (block null) wardens.
    Order: block-specific first, then entries with an explicit shift, then name. ROLE entries are one per
    warden, from active, unrevoked `WARDEN` assignments for the property whose profile `status` is
    `ACTIVE`; name falls back to `"Warden"`. `property_staff` has no `is_primary` column, so there is no
    primary-first ordering.
  - **Timezone:** an invalid `properties.timezone` falls back to `Asia/Kolkata` (returned in
    `property.timezone`) instead of failing the call.
  - `generated_at` is UTC ISO-8601 (`YYYY-MM-DDTHH:MM:SSZ`). Staff callers are not guardians and get
    `CONTACTS_FORBIDDEN`.

### B21: `fn_approve_refund` requires a reason (behaviour change, migration)

- **Signature unchanged:** `fn_approve_refund(p_refund_id uuid, p_decision text, p_reason text DEFAULT NULL) RETURNS refunds`.
  SECURITY DEFINER. Grant: authenticated (existing).
- **New checks**, before the row lock:
  - `btrim(p_reason)` must be 3–500 chars.
  - Null or shorter: `'A reason is required to approve or reject a refund (at least 3 characters).'`
    (`22023 REFUND_REASON_REQUIRED`).
  - Longer: `'The reason must be at most 500 characters.'` (`22023 REFUND_REASON_TOO_LONG`).
  - The reason is stored trimmed in `decision_reason`.
- **Existing errors (messages unchanged; hints added; SQLSTATE set per §0.3, was the default `P0001`):**

| Message | SQLSTATE | Hint |
|---|---|---|
| `'Not authenticated'` | `28000` | `NOT_AUTHENTICATED` |
| `'p_decision must be APPROVED or REJECTED'` | `22023` | `REFUND_DECISION_INVALID` |
| `'Refund not found'` | `P0002` | `REFUND_NOT_FOUND` |
| `'Only HOSTEL_ADMIN may approve/reject refunds'` | `42501` | `REFUND_FORBIDDEN` |
| `'Refund is not pending approval (status=%)'` | `23514` | `REFUND_NOT_PENDING` |
| `'Self-approval blocked'` | `42501` | `REFUND_SELF_APPROVAL` (maker-checker) |

  The reason checks run before the row lock and before the role check, so a non-admin calling without
  a reason gets `REFUND_REASON_REQUIRED`, not `REFUND_FORBIDDEN`.

- **Web edits:**
  - `approveRefundSchema.reason` becomes `z.string().trim().min(3).max(500)` (required);
  - the decision dialog makes the field required;
  - `decideRefund` passes it through.
- **Observable:** `REFUND_APPROVED` and `REFUND_REJECTED` notifications always carry `payload.reason`.
  The audit is unchanged (`trg_refunds_audit` and web `writeFinanceAudit`).
- **Mobile** calls `supabase.rpc('fn_approve_refund', { p_refund_id, p_decision, p_reason })` directly. It
  always requires a reason of at least 3 chars in the UI, so the same code works before and after B21.
- **Tests:**
  - A null reason → `REFUND_REASON_REQUIRED`.
  - The initiator approves → `REFUND_SELF_APPROVAL`.
  - A non-admin → `REFUND_FORBIDDEN`.

### B22: `fn_admin_update_complaint`, RPC

- **Signature:** `fn_admin_update_complaint(p_complaint_id uuid, p_patch jsonb) RETURNS jsonb`.
  SECURITY DEFINER. Grant: authenticated.
- **Ports:** the update branch of `saveAdminComplaint` (`property-complaints.functions.ts`), including its
  audit.
- **Patch semantics:**
  - A key that is present means "set it"; an absent key means "unchanged".
  - Allowed keys:

| Key | Rule |
|---|---|
| `title` | 3–160 |
| `description` | 5–4000 |
| `category_id` | uuid; an active, non-deleted category of the same property |
| `priority` | `LOW\|MEDIUM\|HIGH\|URGENT` |
| `status` | target status |
| `resolution_summary` | 3–2000 |
| `assigned_to` | uuid or null |
| `sla_due_at` | ISO, after `created_at` |

  - Any other key → `22023 COMPLAINT_PATCH_INVALID`. Student, room, bed and `created_at` edits stay on
    web.
- **Logic:**
  1. Check `uid`, then lock the complaint (`deleted_at is null`, else `P0002 COMPLAINT_NOT_FOUND`).
  2. **Authorization:** `is_hostel_admin(uid, tenant, property)`; otherwise `42501 COMPLAINT_FORBIDDEN`.
     This is property-scoped, so stricter than web's tenant-level `has_tenant_role`.
  3. **Assignee:** the user must have an active `WARDEN` assignment for the same tenant and property,
     with `block_id` null or equal to the complaint's block and `permissions->>'complaints'` not equal
     to `'false'`. Otherwise `22023 COMPLAINT_ASSIGNEE_INVALID` (web `assertWarden`).
  4. **Status target:**
     - If `assigned_to` changes to non-null while the status is `OPEN` or `REOPENED` and no `status` key
       is given, the target becomes `ASSIGNED`.
     - Transitions follow web `COMPLAINT_STATUS_TRANSITIONS`:
       - OPEN → ASSIGNED, IN_PROGRESS, RESOLVED
       - ASSIGNED → IN_PROGRESS, RESOLVED
       - IN_PROGRESS → RESOLVED
       - REOPENED → ASSIGNED, IN_PROGRESS, RESOLVED
       - WAITING_FOR_STUDENT → IN_PROGRESS, RESOLVED
     - Errors:
       - target `CLOSED` → `23514 COMPLAINT_CLOSE_AUTOMATIC`;
       - target `REOPENED` → `23514 COMPLAINT_USE_REOPEN_OVERRIDE` (use the existing
         `fn_admin_reopen_complaint(p_complaint_id, p_reason)`);
       - any other illegal move → `23514 COMPLAINT_TRANSITION_INVALID`;
       - `ASSIGNED` without an assignee → `22023 COMPLAINT_ASSIGNEE_REQUIRED`.
     - Entering `RESOLVED` requires `resolution_summary` (`22023 COMPLAINT_SUMMARY_REQUIRED`) and sets
       `resolved_by = uid`.
  5. `sla_due_at` moved into the future clears `sla_breached_at`.
  6. Update only the changed columns. Existing triggers still apply:
     - transitions, resolution summary, assignee validation;
     - notifications such as `COMPLAINT_ASSIGNED` and `COMPLAINT_RESOLVED*`.
  7. **Audit:** `COMPLAINT_UPDATED_BY_ADMIN` (`entity_type 'complaints'`), `before_data` and
     `after_data` with changed fields only, `metadata {complaint_number, channel:'mobile'}`. No audit row
     when nothing changed.
- **Returns** `{ "id": "uuid", "complaint_number": "…", "status": "…", "changed": ["assigned_to","status"] }`.
- **Idempotency:** applying the same patch twice gives `changed: []` the second time.
- **Implemented (amended during implementation)** in `20261208091600_fn_admin_update_complaint.sql`:
  - Patch values must be JSON strings; only `assigned_to` and `resolution_summary` may be `null`. Anything
    else (or a non-object patch) → `22023 COMPLAINT_PATCH_INVALID`. Keys are validated before the
    complaint is loaded.
  - New per-field hints (all `22023`): `COMPLAINT_TITLE_INVALID`, `COMPLAINT_DESCRIPTION_INVALID`,
    `COMPLAINT_CATEGORY_INVALID`, `COMPLAINT_PRIORITY_INVALID`, `COMPLAINT_STATUS_INVALID` (unknown
    status), `COMPLAINT_SUMMARY_INVALID` (over 2000 chars), `COMPLAINT_SLA_INVALID` (unparseable, or not
    after `created_at`). A malformed `assigned_to` uuid is `COMPLAINT_ASSIGNEE_INVALID`.
  - The assignee must hold a WARDEN role **on that exact property** (`property_id = complaint.property_id`,
    as web `assertWarden`); a tenant-wide warden row does not qualify.
  - `resolution_summary` is only applied when the target status is RESOLVED (web parity); otherwise it
    is ignored. The summary is trimmed with the same whitespace rule as the database trigger.
  - `changed` lists patch keys only. `assigned_at`, `resolved_by` and a cleared `sla_breached_at` are
    written and audited but not listed in `changed`.
  - The update is one dynamic `UPDATE` of the changed columns only, so column-specific triggers fire only
    for real changes.

**RLS tests:**

- **Allowed:** an admin of the property.
- **Denied:** an admin of another property, if the scope is per property; a warden; cross-tenant.
- **Assignee:** a warden of another block → `COMPLAINT_ASSIGNEE_INVALID`.

**CMP1 amendment (owner decision 2026-12-09; web migration
`20261209090000_complaints_immutable_auto_priority.sql`, capability `CMP1`):**

- A raised complaint's content never changes for anyone (students, parents, wardens, accountants,
  admins, Edge Functions, definer RPCs). `trg_complaints_immutable_content` (BEFORE UPDATE) raises
  `42501 COMPLAINT_IMMUTABLE` on a change to tenant, property, block, room, bed, student, category,
  number, title, description, priority, `is_anonymous`, `created_by` or `created_at`. Only sessions
  without a JWT (migrations, SQL console) and the FK `ON DELETE SET NULL` of a deleted block / room / bed
  are exempt.
- Priority is set by `trg_complaints_auto_priority` (BEFORE INSERT) from the title + description
  (`fn_complaint_classify_priority`, category default as the baseline). A client-sent priority is ignored.
- B22 keeps its signature but only changes `status`, `assigned_to` and `resolution_summary`. `title`,
  `description`, `category_id`, `priority` and `sla_due_at` are still accepted when they repeat the stored
  value and raise `COMPLAINT_IMMUTABLE` otherwise.
- **Mobile:** `AdminComplaintPatch` has only `status`, `resolution_summary` and `assigned_to`; the admin
  Edit sheet is gone; no create form sends or shows a priority (a "set automatically" note instead). These
  hold whether or not `CMP1` is deployed; the key only picks the note's wording (from your description /
  from the category).
- *(2026-12-09)* The staff detail and list show Assign / Reassign warden (this RPC with `assigned_to`) and
  the status moves only. The classifier rules (tightened 2026-12-09: finance words cap at MEDIUM, outages
  graded by scope) are in the CMP1 section below.

### B16: Push notifications (migration and EF)

#### Migration

**Table 1: `public.device_push_tokens`**

```sql
create table public.device_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tenant_id uuid references public.tenants(id) on delete cascade,  -- workspace this device is in; null = all
  expo_push_token text not null unique,
  platform text not null check (platform in ('ios','android')),
  device_id text,              -- app installation id
  app_version text,
  locale text check (locale is null or locale = 'en'),  -- English only (D-EN, 2026-12-08)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  failure_count integer not null default 0
);
```

- RLS is enabled and forced. Policies are **self-only**: SELECT and DELETE `using (user_id = auth.uid())`.
- There is no INSERT or UPDATE policy; writes go through the RPCs.

**Table 2: `public.background_jobs`**

Created as specified in web `docs/DB-SCHEMA.md` §73; it does not exist in the live DB today.

- Columns: `id`, `tenant_id`, `property_id`, `job_type`, `payload`, `status`, `priority`,
  `attempt_count`, `max_attempts`, `run_after`, `locked_at`, `locked_by`, `last_error`,
  `idempotency_key`, `created_at`, `completed_at`.
- `status` is one of `PENDING|PROCESSING|COMPLETED|FAILED|DEAD_LETTER|CANCELLED`.
- Constraints and indexes: `unique(job_type, idempotency_key)`; index `(status, run_after, priority)`.
- RLS is enabled and forced, with **no policies** (service role only).

**RPCs:**

| Function | Grant | Behaviour |
|---|---|---|
| `fn_register_push_token(p_expo_push_token text, p_platform text, p_device_id text, p_tenant_id uuid, p_app_version text, p_locale text) RETURNS uuid` | authenticated | See the validation list below. Upserts on `expo_push_token`, re-assigning the token to `auth.uid()` (one device, one user), resets `failure_count`, sets `last_seen_at`, and returns the row id. |
| `fn_unregister_push_token(p_expo_push_token text) RETURNS void` | authenticated | `delete … where expo_push_token = p and user_id = auth.uid()`. Idempotent. |
| `fn_claim_background_jobs(p_job_type text, p_limit int, p_worker text) RETURNS SETOF background_jobs` | service_role only | `FOR UPDATE SKIP LOCKED`, `status='PENDING' and run_after <= now()`, ordered by `priority, run_after`. Sets `PROCESSING`, `locked_at`, `locked_by` and `attempt_count+1`. |
| `fn_finish_background_job(p_job_id uuid, p_status text, p_error text, p_retry_after_seconds int DEFAULT NULL) RETURNS void` | service_role only | `COMPLETED`, `FAILED` (rescheduled as `PENDING` with a backoff when `attempt_count < max_attempts`, else `DEAD_LETTER`) or `CANCELLED`. `p_error` is redacted to at most 500 chars. |

`fn_register_push_token` validation:

- the token matches `^Expo(nent)?PushToken\[.+\]$` (`22023 PUSH_TOKEN_INVALID`);
- the platform is valid;
- if `p_tenant_id` is given, `is_tenant_member(uid, p_tenant_id)` is true (`42501 PUSH_TENANT_FORBIDDEN`).

**Enqueue trigger:**

- `trg_notifications_enqueue_push`, `AFTER INSERT ON notifications FOR EACH ROW`,
  `WHEN (new.channel='IN_APP' and new.recipient_user_id is not null and new.read_at is null)`.
- Function `fn_enqueue_push_for_notification()`, SECURITY DEFINER, exception-safe (RAISE WARNING only).
- Steps:
  1. Return if no token exists for the recipient with `tenant_id is null or tenant_id = NEW.tenant_id`.
  2. Return if the recipient is a student whose KYC is not verified and the event is not `KYC_*`. This
     mirrors the `"notifications recipient read"` policy: never push what the user cannot read.
  3. Insert into `background_jobs`: `job_type 'PUSH_NOTIFICATION'`, `payload {notification_id}`,
     `idempotency_key 'push:'||NEW.id`, `on conflict do nothing`.

**Cron:** job `push-dispatch`, every minute. Call `net.http_post` to `/functions/v1/push-dispatch` with
header `x-hostylia-internal` = vault `INTERNAL_FUNCTION_SECRET` (the `fn_dispatch_notification` pattern).

**Cleanup:** a daily cron deletes `background_jobs` rows in `COMPLETED` or `CANCELLED` older than 7 days.

#### Edge Function `push-dispatch` (internal only)

- `verify_jwt = false`.
- **Auth:** the `x-hostylia-internal` header must equal `INTERNAL_FUNCTION_SECRET` (constant-time
  compare); otherwise `401 UNAUTHORIZED`. Mobile never calls it.
- **Secret:** `EXPO_ACCESS_TOKEN`.
- **Request:** `{ "limit": "int ≤ 500 (default 500)" }`.
- **Flow:**
  1. Claim jobs (`PUSH_NOTIFICATION`).
  2. Load the notification rows. If a row is missing (dismissed) or `read_at` is set, finish the job as
     `COMPLETED` (skipped).
  3. Build messages:
     - `to`: every token of the recipient (tenant-matched);
     - `title` and `body` from the payload, using the §1.2 fallback when `title` is absent;
     - `data` per §1.4;
     - `channelId` per §1.4, `sound 'default'`, `priority 'high'`;
     - `badge`: the recipient's unread IN_APP count (should).
  4. POST to `https://exp.host/--/api/v2/push/send` in chunks of 100, with `Authorization: Bearer EXPO_ACCESS_TOKEN`.
  5. Handle the response:

| Result | Action |
|---|---|
| Ticket `ok` | job `COMPLETED` |
| Ticket error `DeviceNotRegistered` | delete that token (`pruned_tokens`) |
| Other ticket error | increment `failure_count`; delete the token after 5 |
| HTTP 429 or 5xx | `FAILED` with `p_retry_after_seconds = 60 * 2^attempt` |

  Receipt polling (`/push/getReceipts`) is optional in v2 (**should**, not must).
- **200:** `{ "ok": true, "claimed": 0, "sent": 0, "skipped": 0, "failed": 0, "pruned_tokens": 0 }`.
- **Idempotency:** one job per notification (`push:{notification_id}`), and a job that is claimed but
  crashes is retried by `attempt_count`. A rare duplicate push after a crash mid-send is accepted.

#### Implemented (amended during implementation)

In `20261208091700_push_notifications.sql`, `supabase/functions/push-dispatch/index.ts` and
`supabase/config.toml` (`[functions.push-dispatch] verify_jwt = false`). Table columns, RPC names and
signatures above are unchanged. Differences:

- **Register / unregister (what mobile sees):**
  - `p_device_id`, `p_tenant_id`, `p_app_version` and `p_locale` default to `NULL`, so they can be omitted.
  - `p_platform` is case-insensitive. An unknown platform gives `22023 PUSH_PLATFORM_INVALID`. No session
    gives `28000 NOT_AUTHENTICATED` (both RPCs).
  - `p_locale` is accepted but ignored: the server always stores `'en'` (D-EN, 2026-12-08: English only, no
    server-side localization). The app sends `'en'`; older builds that send a device locale (`hi-IN`, ...) still
    succeed. The parameter stays in the signature so no client breaks.
  - When `p_device_id` is given, the caller's other tokens for the same installation are deleted (token
    rotation). Each user keeps at most their 10 most recently seen tokens.
  - `fn_unregister_push_token` on someone else's (or an unknown) token is a silent no-op.
- **Enqueue trigger:** `trg_notifications_enqueue_push` is `AFTER INSERT … REFERENCING NEW TABLE … FOR
  EACH STATEMENT` (not `FOR EACH ROW`), so a notice broadcast inserting thousands of rows does one
  `INSERT … SELECT` and one exception sub-transaction. The filter is the same: `channel='IN_APP'`,
  recipient set, `read_at is null`, a tenant-matched token exists. The KYC rule copies the
  `"notifications recipient read"` policy exactly: only `KYC_APPROVED` / `KYC_REJECTED` bypass it (not
  every `KYC_*`). Job `priority` is 3.
- **Extra worker RPCs** (all service_role only):
  - `fn_finish_background_jobs(p_results jsonb) RETURNS int` is the batch form of
    `fn_finish_background_job`. It takes `[{id, status, error, retry_after_seconds}]`, at most 1000.
  - `fn_push_dispatch_payloads(p_notification_ids uuid[])` returns, in one round trip, each row plus
    `is_read`, `is_readable` (the policy rule), `unread_count` (badge, capped at 100) and the
    tenant-matched `tokens`.
  - `fn_record_push_token_failures(p_tokens text[], p_prune_after int DEFAULT 5) RETURNS int` adds 1 to
    `failure_count` and returns how many tokens it pruned.
  - Also `fn_background_job_lease()` (10 minutes), `fn_invoke_push_dispatch()` (the cron entry point)
    and `fn_cleanup_background_jobs()`.
- **Claim:** a `PROCESSING` job whose `locked_at` is older than the 10-minute lease is re-claimed. When it
  has no attempts left it goes to `DEAD_LETTER` instead. `p_limit` is clamped to 1–500.
- **Finish:**
  - Finishing a job that is not `PROCESSING` is a no-op (idempotent). An unknown status gives
    `22023 JOB_STATUS_INVALID`.
  - The default backoff is `60 * 2^attempt_count` seconds, clamped to 1 s – 1 day.
  - `last_error` has any `ExponentPushToken[…]` replaced by `ExpoPushToken[redacted]`, then is cut to
    500 chars.
- **Cron:** `push-dispatch` (`* * * * *`) runs `fn_invoke_push_dispatch()`, which calls the function only
  when a push job is due, so an idle minute costs no invocation. It sends the existing pg_net header set
  plus `x-hostylia-internal` from Vault. `background-jobs-cleanup` runs at `30 21 * * *` (03:00 IST) and
  deletes `COMPLETED` / `CANCELLED` rows older than 7 days, at most 20,000 per run. `DEAD_LETTER` rows are
  kept.
- **Ticket handling (refines the table above):**
  - `DeviceNotRegistered`: delete the token.
  - `MessageRateExceeded` and `InvalidCredentials`: transient. Retry the job and do **not** count it
    against the token, because a bad FCM/APNs credential must not prune every token.
  - `MessageTooBig`: the job completes and the token is not counted.
  - Any other error: `failure_count + 1`, and the token is pruned at 5.
  - A request-level failure (network, timeout, any non-2xx, a malformed response): transient for every
    message in that chunk. After one such failure, or 90 s into the run, no more chunks are sent and their
    jobs are rescheduled.
- **Job outcome:**
  - At least one accepted ticket → `COMPLETED`, even if other devices failed, to avoid duplicate pushes.
  - Otherwise, any transient failure → `FAILED` with `min(60 * 2^attempt, 3600)` seconds.
  - Otherwise → `COMPLETED`, with `last_error = 'no device accepted: …'`.
  - A job with an unreadable payload → `CANCELLED`.
- **Counters** count jobs, not messages:
  - `sent`: at least one accepted ticket;
  - `skipped`: dismissed, read, not readable, no tokens, or a bad payload;
  - `failed`: rescheduled, dead-lettered, or every ticket rejected.
- **Push message:**
  - `title` falls back to the title-cased `event_type`, and is cut to 120 chars. `body` is cut to 400.
  - `data` follows §1.4 and also carries the legacy `pass_id` when it is present.
  - `audience` falls back to the fixed §1.2 values (`FEE_REMINDER` by `template_key`, `KYC_APPROVED` /
    `KYC_REJECTED` → `STUDENT`, `COMPLAINT_RESOLVED` → `ADMIN`), otherwise `null`.
  - `badge` = `unread_count`.
- **Legacy rows (amended, Phase 6 audit 2026-12-08):** `audience` also falls back to ADMIN for
  `REFUND_PENDING_APPROVAL` / `SUPPORT_TICKET_RESOLVED`, WARDEN for `REFUND_PENDING_VERIFICATION`, then to
  the role named by the template-key suffix (`_student`, `_parent`, `_warden`, `_admin`). A row without
  `title` uses "Fee reminder" / "Payment received" / "Complaint overdue" for `FEE_REMINDER` /
  `PAYMENT_RECEIPT` / `COMPLAINT_SLA_BREACH`; without `body`, those three build one from their reference
  numbers ("Invoice INV-1 · ₹1500 · due 08 Dec"). See §1.5.
- **`EXPO_ACCESS_TOKEN` is optional.** It is sent as a Bearer token when set, and is required only if Expo
  "enhanced push security" is turned on. Receipt polling is not implemented (it was a should).

#### Mobile contract (Phase 6)

- **Register** after login and permission grant, and on every app start (refreshes `last_seen_at`):
  `rpc('fn_register_push_token', { p_expo_push_token, p_platform, p_device_id, p_tenant_id: activeTenantId, p_app_version, p_locale })`.
- **Workspace switch:** call register again with the new `p_tenant_id`.
- **Logout:** `rpc('fn_unregister_push_token', { p_expo_push_token })` **before** `auth.signOut()`, because
  the RPC needs the session.
- **Tapping a push:** route by §1.3 using `data`, then dismiss the row (`notification_id`).
- **Language:** push text is the DB's English `title`/`body`. Localized push is out of scope for v2.

**RLS tests:**

- A user reads and deletes only their own tokens.
- A direct insert is denied.
- Register re-assigns a token from user A to user B.
  - *Accepted risk (review 2026-12-07):* someone who learns another device's token can claim it. They
    gain no read access (pushes go to the device), the victim's device misses its own pushes until the
    app's next start re-registers and claims the token back. A `device_id` match would not help (it is
    client-supplied too). Tokens are never readable by other users.
- `background_jobs` gives `anon` and `authenticated` no rows.
- The trigger skips an unverified student's non-KYC rows.

### B23: Notification preferences and admin gate alerts (D-ADMIN-GATE), migration

**Owner decision D-ADMIN-GATE (2026-12-08, binding).** Wardens are the actors for gate passes and late
returns and keep getting every `GATE_PASS_REQUESTED` / `LATE_ENTRY`. Hostel Admins are accountable and get:

- **(a) Fallback:** the same `GATE_PASS_REQUESTED` / `LATE_ENTRY` rows, immediately, when the property has
  no warden who can act (see "Actor" below).
- **(b) Escalation:** one `GATE_PASS_ESCALATED` row per pass and admin when the pass is still pending past
  the property threshold.
- **(c) Opt-in:** "every gate pass request" and "every late return" switches, plus phone-push mutes per
  category for every user.

Critical safety events are never muted: `GATE_EVENT` (a parent's child out / in / late), `GATE_PASS_OVERDUE`,
`GATE_PASS_ESCALATED`. A mute only stops the **push**; the in-app row (bell / inbox) is always written.

File: `20261208092000_notification_preferences_and_gate_escalation.sql`. Apply after `091900`. It redefines
`fn_notify_wardens_gate_pass_request` (live), `fn_notify_gate_event` (B1.2, `090300`) and
`fn_enqueue_push_for_notification` (B16, `091700`); triggers are unchanged.

#### Schema

- `properties.gate_pass_escalation_minutes smallint` (NULL = 30, CHECK 5..720). There is no UI for it yet;
  set it in SQL.
- `notification_preferences`:
  - columns: `id`, `tenant_id`, `user_id`, `gate_pass_requests_all bool`, `late_returns_all bool`,
    `push_muted_categories text[]`, `created_at`, `updated_at`;
  - UNIQUE `(tenant_id, user_id)`; CHECK categories ⊆ {gate, fees, complaints, notices, chat, general};
  - RLS enabled + forced. `authenticated` may only SELECT its own rows (`user_id = auth.uid()`), and the
    RPC below is the only write path.
- `gate_pass_escalations`: the escalation ledger, one row per pass. Its PK `gate_pass_id` is the
  idempotency guard. Columns: `threshold_minutes`, `waited_minutes`, `recipient_count`, `escalated_at`,
  `resolved_at`, `resolved_status`. Staff can read it via `can_view_gate_passes`.

#### RPCs (authenticated, SECURITY DEFINER, self-only)

```
fn_get_notification_preferences(p_tenant_id uuid default null) returns jsonb
fn_update_notification_preferences(p_tenant_id uuid default null,
  p_gate_pass_requests_all boolean default null, p_late_returns_all boolean default null,
  p_push_muted_categories text[] default null) returns jsonb   -- NULL = unchanged
```

**Tenant.**
- The tenant must be one of the caller's own: a membership or role assignment, a guardian link, or a
  student record. Otherwise `42501 PREFS_TENANT_FORBIDDEN`.
- With NULL, the server takes the caller's most recent workspace: latest role assignment → ACTIVE
  membership → guardian → student. If none exists, `P0002 PREFS_NO_WORKSPACE`.
- Mobile always passes the active workspace's `tenantId`.

**Update rules.**
- An opt-in set to `true` by a non-admin fails with `42501 PREFS_OPT_IN_FORBIDDEN`.
- An unknown category fails with `22023 PREFS_CATEGORY_INVALID`.
- `p_push_muted_categories` replaces the whole stored set. It is stored de-duplicated, in canonical order.
- A non-admin's stored opt-ins are cleared on any write.
- `28000 NOT_AUTHENTICATED` without a session.

**Response (both RPCs):**

```json
{ "tenant_id": "uuid", "gate_pass_requests_all": false, "late_returns_all": false,
  "push_muted_categories": ["fees"], "can_opt_in_gate_alerts": true,
  "push_categories": ["gate","fees","complaints","notices","chat","general"],
  "critical_event_types": ["GATE_EVENT","GATE_PASS_OVERDUE","GATE_PASS_ESCALATED"],
  "gate_escalation_default_minutes": 30, "updated_at": "timestamptz|null" }
```

The two opt-ins are **effective** values: the stored flag AND the caller is still an active, unrevoked,
not-suspended Hostel Admin of the tenant (`fn_can_opt_in_gate_alerts` checks the assignment and that the
profile is not SUSPENDED / DISABLED, the same people `fn_gate_admin_ids` delivers to). A revoked or
suspended admin's opt-ins therefore read `false` (and `can_opt_in_gate_alerts` is `false`), matching
delivery; turning an opt-in on is refused (`PREFS_OPT_IN_FORBIDDEN`).

#### Recipients

**Actor.** An actor is an active WARDEN assignment with `revoked_at` null, whose profile is not SUSPENDED /
DISABLED, whose property scope (null or equal) and block scope (null or equal to the pass's / event's block)
cover the pass, and whose permission is not `'false'`. The permission is `gate_passes_edit` for a request
(the warden must be able to decide) and `gate_passes_view` for a late return. This is the same rule as
`has_operational_permission_scope`. A block-scoped warden is therefore not an actor for a pass with no block.

**Admins.** Active, unrevoked, not-suspended HOSTEL_ADMIN assignments with a property scope that is null or
equal (`fn_gate_admin_ids`).

- **`GATE_PASS_REQUESTED`:** every active, unrevoked WARDEN of the property (property scope null or
  equal, any block, whatever the gate permission: the unchanged web set; profiles SUSPENDED / DISABLED
  skipped), plus admins when there is no actor (`recipient_reason` `NO_ACTIVE_WARDEN`) or when the admin
  opted in (`OPTED_IN`). "Actor" only decides the admin fallback; it does not filter the warden rows.
  - One row per user: someone who is both warden and admin gets one row, the admin one when there is
    no actor.
  - Fallback title: "Gate pass needs your approval".
  - Idempotency key unchanged: `gate_pass_request:<pass>:<user>:requested`.
- **`LATE_ENTRY`:** wardens whose property and block scope cover the event (web listPropertyWardenIds
  rule; revoked and SUSPENDED / DISABLED skipped), and admins by the same fallback / opt-in rule with
  `gate_passes_view`. `gate_pass_id` is `null` for a late return without a pass: web opens the Gate page,
  mobile the Gate feed.
  - Fallback body adds ". No active warden covers this property."
  - Key unchanged: `late_entry:<event>:<user>`.
- **New payload keys on both:** `audience` (`WARDEN` | `ADMIN`), `recipient_reason` (`WARDEN` |
  `NO_ACTIVE_WARDEN` | `OPTED_IN`), `student_id`, and `out_at` (requests only).

#### Escalation (`GATE_PASS_ESCALATED`, template `gate_pass_escalated_admin`)

The scan runs every 5 minutes as cron `gate-pass-escalation-scan` → `fn_scan_gate_pass_escalations()`
(service_role only). It works in bounded batches of 200 passes per run.

**Which passes.**
- Status is `PENDING_WARDEN` / `PENDING_PARENT`.
- The pass was created within the last 3 days, and `expected_in_at` is still in the future. Stale
  historical passes never flood admins on deploy.
- The pass has no ledger row yet.
- The property has at least one admin to tell right now (`fn_gate_admin_ids`). A pass at a property with
  neither an acting warden nor an admin gets no ledger row, so it is escalated by the first run after an
  admin is assigned or reinstated (while still pending and in the window), and such passes never fill
  the 200-pass batch.

**When a pass is due.** `threshold` = the property value, else 30, and `lead` = least(threshold, 10). The
pass is due at greatest(created + lead, least(created + threshold, out_at − lead)). That is the threshold,
or earlier when the student is due to leave inside the window. The warden always gets at least `lead`
minutes first.

**Per pass.**
1. Re-check the pass under `FOR SHARE`.
2. Insert the ledger row (`ON CONFLICT DO NOTHING`).
3. Send one row per admin with key `gate_pass_escalated:<pass>:<admin>`.
4. If the admins vanished between selection and send (nobody to tell), the pass's ledger row is rolled
   back (counted as `no_recipient` in the result) so a later run retries it.

Each pass runs in its own exception block. The scan is idempotent: a rerun sends nothing new. Result:
`{escalated, notified, resolved, no_recipient}`.

**Payload.**
- `title` "Gate pass still waiting: {student}".
- `body` "Pass {no} has waited {n} min for a warden. Planned out {time}." plus the reason.
- `audience` ADMIN, `gate_pass_id`, `pass_number`, `student_id`, `student_name`, `out_at`,
  `requested_at`, `waited_minutes`, `threshold_minutes`.

**Resolve.**
- Trigger `trg_gate_passes_resolve_escalation` (AFTER UPDATE OF status, leaving PENDING_*) marks the
  ledger row resolved.
- It also marks that pass's unread escalation rows read, with `payload.resolved = true`, so a decided
  pass stops nagging.
- The scan also sweeps any it missed.

Late returns already escalate via `GATE_PASS_OVERDUE` (unchanged).

#### Push (B16)

- `fn_enqueue_push_for_notification` (`091700`) skips the push job when the recipient muted the row's
  category in that tenant.
- The category comes from `fn_notification_push_category(event_type)`, the same prefix rule as §1.4,
  `push-dispatch` `channelFor` and mobile `channels.ts`; change all three together.
- Critical types (`fn_is_critical_notification`) are always pushed.
- Mutes are read at enqueue time. A mute changed between enqueue and dispatch applies to the next row.

#### Clients

- **Web:** a "Notifications" card on every role's profile (`NotificationPreferencesCard`). It shows the
  admin opt-ins, the six push switches and a locked "Safety alerts" row, and is hidden until the RPC
  exists.
- **Web bell:** `audience` ADMIN gate rows open `/admin/gate?passId=` after switching the admin property
  switcher to the row's property. Warden rows open `/warden/gate?passId=` for `GATE_PASS_*` only.
  `LATE_ENTRY` rows (WARDEN / ADMIN, `gate_pass_id` may be null) open the Gate page without a pass.
  `/admin/gate` is new: the shared Gate page in admin mode.
- **Admin property focus (all entry points):** a Hostel Admin opening any row first switches the active
  property to the row's `property_id` when they can read it: web bell (`usePropertyStore`), mobile push
  tap and mobile inbox tap (shared `src/features/notifications/focus-property.ts`), so a row from another
  property (fallback / escalation / late return) never lands on "not found".
- **Mobile:** the Notifications screen gets a "Your choices" block with the same settings and meaning.
  - Wrappers `getNotificationPreferences` / `updateNotificationPreferences` in `db.pending.ts`.
  - Gated on capability `B23`, with a silent fallback (hidden) when the item is not deployed.
  - `GATE_PASS_ESCALATED` uses the gate channel and routes Admin → Operations › Gate › Approvals
    (`passId`).
  - The value list (`value.ts`) promises admins only the fallback and the escalation.

**RLS tests (`rls_tests.sql`, section D-ADMIN-GATE / B23):**
- **Preferences:** self-only read, with no direct writes. Covers a cross-tenant RPC, anon, non-admin
  opt-in, an unknown category, a revoked admin, and the colleague / student / parent self paths.
- **GATE_PASS_REQUESTED:**
  - the acting warden only;
  - the admin when opted in;
  - the admin when there is no actor;
  - one row for a warden who is also an admin;
  - the admin when the only warden is suspended.
- **LATE_ENTRY:** opt-in, the fallback after the last warden is revoked, wrong property, and cross-tenant.
- **Escalation:** exactly the due passes, an idempotent rerun, per-admin rows, a critical push despite a
  `gate` mute, a muted `FEE_REMINDER` (no job) against an unmuted `COMPLAINT_CREATED` (job), ledger RLS,
  and resolve on decision.

`gate_pass_request_notification_tests.sql` was updated for the new audience.

### B24: Collab backend follow-ups (D-TAKEOVER, staff directory, roster, payments), migration

Migration `20261208092100_collab_backend_followups.sql` (capability `B24`). Deploy after `092000` (it
redefines notification functions from `090300`, `091700` and `092000`). Every new function is
`SECURITY DEFINER SET search_path = public`; every notification trigger is exception-safe
(`RAISE WARNING`, never blocks the write). Tests: `supabase/tests/rls_tests.sql`, section "B24".

#### Recipient hygiene (behaviour changes)

- Every staff recipient query now requires `role_assignments.revoked_at IS NULL` and a reachable
  profile (`fn_profile_is_reachable`: not SUSPENDED / DISABLED): `COMPLAINT_CREATED`,
  `COMPLAINT_RESOLVED` (admins), `COMPLAINT_MESSAGE` (admin branch), leave, move-out and refund
  notifications.
- `COMPLAINT_RESOLVED` to admins is now **property-scoped** (was every tenant admin) and carries
  `audience: "ADMIN"`.
- Refund notifications carry `refund_id`, `student_id`, `audience` and a `body`. Queue rows: WARDEN
  (deposit clearance) / ADMIN (approval). Outcome rows (`REFUND_APPROVED` / `_REJECTED` / `_COMPLETED` /
  `_FAILED`) to the initiator: STUDENT when the initiator is the student, else the initiator's portal at
  the refund's property (active, unrevoked assignment, Hostel Admin first): ADMIN, ACCOUNTANT or WARDEN;
  no key when none applies (e.g. a Super Admin). Web bell: ACCOUNTANT → `/accountant/refunds`, ADMIN →
  `/admin/finance/pnl`, WARDEN → `/warden/refunds`, STUDENT → `/student/fees`; a row without `audience`
  falls back on the signed-in role. Mobile already routes by role (`refund_id`).
- Complaint auto-assign skips revoked / suspended wardens and wardens with `permissions.complaints =
  false`. `fn_complaint_validate_assignee` requires an unrevoked grant and **skips validation on an
  UPDATE that does not change the assignee** (a warden who left no longer blocks status moves on
  their old complaints). HINT `COMPLAINT_ASSIGNEE_INVALID`.

#### `fn_property_staff_directory(p_property_id uuid, p_user_ids uuid[] DEFAULT NULL)`, RPC

- **Returns** `TABLE(user_id, full_name, role, block_id, employee_id, handles_complaints, is_current)`;
  `role` is WARDEN, HOSTEL_ADMIN or ACCOUNTANT; `full_name` = `profiles.full_name`, else the
  `property_staff` roster name. No phone or email.
- **Callers:** super admin, a Hostel Admin of the property, or an active unrevoked WARDEN / ACCOUNTANT
  covering it. Anyone else: `42501` `STAFF_DIRECTORY_FORBIDDEN`. Unknown property: `P0002`
  `PROPERTY_NOT_FOUND`. Grant: authenticated.
- `p_user_ids`: people on screen (assignees) who may have left come back with `is_current = false`.
- **Clients:** web `src/lib/staff-directory.ts` (`usePropertyWardens` falls back to `listStaff` for
  admins before B24); mobile `fetchPropertyStaffDirectory` (`src/lib/db.pending.ts`), used by
  `useAssignableWardens`, so wardens see assignee names too.

#### Complaint status audit

`trg_complaints_audit_status` (AFTER UPDATE OF status, only when it changes) writes `audit_logs`
`COMPLAINT_STATUS_CHANGED` with before / after and `metadata.source` user / system, for every client.
Web `setStaffComplaintStatus` stops writing its own row once `B24` is live.

#### Refund request idempotency

- New column `refunds.client_request_id uuid`, unique per tenant (`uniq_refunds_tenant_client_request`).
- `trg_refund_00_idempotent_replay` (BEFORE INSERT, fires before the B20 ownership and balance
  guards): a replay raises `23505`, HINT `REFUND_IDEMPOTENT_REPLAY`, `DETAIL` = the existing refund id;
  the same key with a different initiator, payment or amount raises `22023` `IDEMPOTENCY_KEY_REUSED`.
- **Mobile:** `useRequestRefund` sends one key per intent (payment + amount + reason) when `B24` is
  available and treats the replay hint as success by reading the existing refund. Before B24 the column
  is not sent.
- **Web (same contract):** `RefundRequestForm`, `StudentRefundRequestForm` and the move-out deposit
  refund (`MoveOutWizard`) send one `client_request_id` per intent (`useIntentKey`); `initiateRefund`
  passes it only when `B24` is live, returns the existing refund for a replay BEFORE its own balance
  check (the first refund already used that balance), and maps a concurrent `REFUND_IDEMPOTENT_REPLAY`
  to the same success.

#### Refund approve / reject audit (B21 file)

`fn_approve_refund` (`20261208091500`) now writes `audit_logs` `REFUND_APPROVED` / `REFUND_REJECTED` with
before / after snapshots. Web `decideRefund` skips its own audit row once `B21` is live.

#### `PAYMENT_RECEIVED`, trigger

- `trg_payments_notify_received_ins` / `_upd`: a payment that becomes `CAPTURED` (webhook, cash /
  cheque, simulated) notifies the student and every guardian with a live link, portal access on both
  link and account, not deleted, and `can_view_finance` OR `can_pay_fees`.
- Templates `payment_received_student` / `payment_received_parent`. Payload: `title` ("Payment received",
  or "Test payment recorded" for `provider = 'simulated'`), `body`, `payment_id`, `invoice_id`,
  `invoice_number`, `student_id`, `payment_number`, `amount_paise`, `currency`, `mode`, `simulated`,
  `audience` (STUDENT / PARENT); parents also get `student_name`. Key `payment_received:{payment}:{user}`.
- `generate-receipt` / `record-cash-payment` (`_shared/receipt.ts`) stop writing the in-app
  `PAYMENT_RECEIPT` rows once `B24` is live (email / WhatsApp copies unchanged), so nobody is told twice.
  Mobile maps `PAYMENT_RECEIVED` like `PAYMENT_*` (fees channel; `payment_id` opens the receipt).

#### Plan expiry, cron

`fn_scan_subscription_expiry()` runs daily at 03:30 UTC (`subscription-expiry-scan`). Latest
non-cancelled subscription per tenant; end = `trial_ends_at` (TRIAL) else `current_period_end`; window
-14..+8 days, at most 500 per run. States (IST days): `ENDING_SOON` (≤ 7 days), `ENDS_TODAY`, `ENDED`.
Events `SUBSCRIPTION_EXPIRING` / `SUBSCRIPTION_EXPIRED` (template `subscription_expiry_admin`) to every
active unrevoked HOSTEL_ADMIN of the tenant, `property_id` null. Payload: `subscription_id`, `state`,
`ends_at`, `days_left`, `subscription_status`, `plan_name`, `audience: "ADMIN"`; body says to renew from
Settings › Billing on the web. Key `subscription_expiry:{sub}:{YYYYMMDD}:{state}:{admin}` (one per state
per day).

#### D-TAKEOVER: guardian link reviews

- Owner decision: a phone-OTP sign-in **never** re-links a guardian record that is already linked to
  another profile.
- `fn_post_login_link` (step b2) opens a `guardian_link_reviews` row instead (one OPEN row per guardian
  and claimant; a repeat bumps `attempts`), audits `GUARDIAN_LINK_CONFLICT` and notifies the Hostel
  Admins who **answer for the guardian**: `GUARDIAN_LINK_REVIEW`, template
  `guardian_link_review_admin`, payload `review_id`, `guardian_id`, `guardian_name`, `student_id`,
  `student_name`, `audience: "ADMIN"`, title "Parent sign-in needs review". The result gains
  `guardian_reviews_opened` and `guardian_review_pending` (passed through by `post-login-link`).
- **Who answers for a guardian** (`fn_admin_answers_for_guardian`): an active, unrevoked, not-suspended
  HOSTEL_ADMIN of the tenant who is tenant-wide (`property_id` null) or scoped to a property where one of
  the guardian's LIVE children lives (`student_guardians.unlinked_at` null, student not deleted). Derived
  from the live links on every check. The same rule decides who is notified (each with a child at a
  property they cover as the row's `property_id` / `student_id`), who can read the review (and the
  claimant's phone), who can resolve it, and who may unlink a guardian login. A guardian with no live
  child is answered for by tenant-wide admins (and Super Admins) only.
- **A DISMISS stands.** A later sign-in by the same claimant while the record keeps the same owner only
  bumps `attempts` / `last_seen_at` on the dismissed review: no new review, audit or notification, and
  `guardian_review_pending` is `false` (mobile runs post-login-link on every cold start). A new review
  opens only when the record's owner (`linked_profile_id`) has changed since the decision.
- Table RLS (enabled + forced): SELECT for Super Admin or an admin who answers for the guardian (a
  property-scoped admin of another property reads nothing); no direct INSERT / UPDATE / DELETE for
  authenticated.
- `fn_resolve_guardian_link_review(p_review_id, p_decision 'RELINK' | 'DISMISS', p_reason)`: reason
  3..500 chars. RELINK moves `guardians.profile_id` to the claimant (portal on), dismisses other open
  reviews of that guardian and audits `GUARDIAN_RELINKED_AFTER_REVIEW`; DISMISS audits
  `GUARDIAN_LINK_REVIEW_DISMISSED`. Hints: `REVIEW_DECISION_INVALID`, `REVIEW_REASON_REQUIRED`,
  `REVIEW_REASON_TOO_LONG`, `REVIEW_NOT_FOUND`, `REVIEW_FORBIDDEN` (not an admin who answers for the
  guardian), `REVIEW_NOT_OPEN`, `GUARDIAN_NOT_FOUND`, `REVIEW_PHONE_MISMATCH`.
- **No other way to move a login** (`20261208092300`): from a user session, `guardians.profile_id`
  changes only by RELINK inside this RPC (transaction-local flag + matching OPEN review) or by UNLINK
  (set to null) by a Super Admin or an admin who answers for the guardian, audited
  `GUARDIAN_LOGIN_UNLINKED`. Any other change, including a warden or admin PATCH through
  `guardians_write_staff`, a parent changing their own, or a user-session INSERT of a guardian that
  already has a `profile_id`, raises `42501` HINT `GUARDIAN_RELINK_REVIEW_REQUIRED`. The service role
  (verified-phone link) is unaffected. Neither app writes the column from a user session.
- **Clients:** web admin dashboard card "Parent sign-ins to review" (`GuardianLinkReviewCard`, live via
  a `postgres_changes` subscription on the tenant's `guardian_link_reviews`). Mobile shows the
  notification (detail sheet, "Review it on the web"); no mobile resolve UI in v2.

#### `fn_attendance_day_roster(p_property_id, p_date, p_block_id, p_search, p_status, p_limit, p_offset)`, RPC

- Returns `jsonb {date, total, counts{PRESENT, LATE, ABSENT, ON_LEAVE, OUT_PASS, NOT_MARKED}, limit,
  offset, rows[]}`; each row: student, block / floor / room / bed, `status`, `on_leave`, `out_pass`
  {`pass_number`, `out_at`, `expected_in_at`, `is_overdue`}, `mark` {`id`, `status`, `session`, `notes`,
  `marked_at`, `block_id`}.
- Status precedence: ON_LEAVE > OUT_PASS > saved mark (DAILY preferred, else latest) > NOT_MARKED.
  `p_limit` 1..500 (default 200).
- Access: admin sees all; others only blocks where `can_view_attendance` holds. Hints
  `ATTENDANCE_FORBIDDEN`, `ATTENDANCE_STATUS_INVALID`, `ATTENDANCE_DATE_REQUIRED`, `PROPERTY_NOT_FOUND`.
- **Clients:** not wired yet (web and mobile still build the roster on the device; the mobile device
  roster is capped at 2000). Switching needs device QA of bulk-mark; see §6.

#### Realtime publication

Added (only when missing): `complaint_comments`, `leave_requests`, `documents`, `mess_menus`,
`mess_menu_items`, `mess_feedback`, `rooms`, `beds`, `support_tickets`, `support_ticket_messages`,
`refunds`, `payments`, `visitors`, `property_staff`, `property_staff_attendance`, `allocations`,
`guardian_link_reviews`. Realtime applies the subscriber's RLS. Mobile listens to them on a **second**
staff channel opened only when `B24` is available (a channel naming an unpublished table is refused,
which must never take the core channel down); the student complaint thread listens on
`complaint_comments` instead of the 30 s poll.

#### Web moved onto the shared v2 paths (same release)

| Web flow | Before | With the capability live |
|---|---|---|
| Record cash / offline payment | `record_manual_payment` + `generate-receipt` + own audit | `record-cash-payment` EF (`B12`), one idempotency key per dialog intent |
| Gate pass approve / reject | direct update + own SMS | `fn_decide_gate_pass` (`B2`); reject asks for a reason |
| Gate scan | direct insert / update + own late SMS | `gate-scan` EF (`B3`) |
| Notice publish | server fan-out in TypeScript | `fn_publish_notice_now` (`B7`) |
| Post-login linking | TypeScript phone matching | `fn_post_login_link` (`B5`, with the D-TAKEOVER review) |
| Refund decision audit | web audit row | inside `fn_approve_refund` (`B21`) |
| Complaint status audit | web audit row | trigger (`B24`) |

### B25: Accountant student finance directory (S3, D-S3), migration

Migration `20261208092200_accountant_student_finance_directory.sql` (capability `B25`). Deploy after
`092100`. The policy changes and the capability row are in the same transaction, so `B25` present means
the narrowed RLS is live. Every function is `SECURITY DEFINER SET search_path = public` and `STABLE`
(except `fn_add_student_charge`). Tests: `supabase/tests/rls_tests.sql`, section "S3 / B25".

#### Access rule (`fn_student_finance_access`, internal, not executable by `authenticated`)

A caller may see a student's finance identity when, for the student's tenant and property, they are:
Super Admin; Hostel Admin of the tenant; an active, unrevoked ACCOUNTANT assignment whose `property_id`
is null or matches; or an active, unrevoked WARDEN on the property with `can_view_students`,
`can_view_invoices` or `can_view_payments`. Students and parents never pass (they keep their own
self / relationship reads).

#### RPCs (authenticated; `28000 NOT_AUTHENTICATED` without a user)

- `fn_student_finance_labels(p_student_ids uuid[]) RETURNS TABLE (...)`: labels for the ids the caller
  may see (others are silently missing). More than 500 ids → `22023 TOO_MANY_IDS`.
- `fn_student_finance_directory(p_property_id uuid, p_search text DEFAULT NULL, p_filter text DEFAULT 'ALL',
  p_sort text DEFAULT 'NAME', p_offset int DEFAULT 0, p_limit int DEFAULT 25) RETURNS TABLE (..., total_count bigint)`.
  - `p_filter`: `ALL` (live, any status), `DUES` (live, owes on an `ISSUED` / `PARTIALLY_PAID` /
    `OVERDUE` / `PARTIALLY_REFUNDED` invoice with `balance_paise > 0`), `APPLICANT`, `VERIFIED`,
    `ACTIVE`, `NOTICE_GIVEN`, `MOVED_OUT`, `REJECTED` (live, that status), `ARCHIVED` (`deleted_at` set).
  - `p_sort`: `NAME` (full name, id) or `RECENT` (created_at desc, id).
  - Search: name or admission number only (`ILIKE`, LIKE wildcards escaped); never phone / email.
  - Limit clamped to 1..100, offset ≥ 0.
  - Errors: `42501 STUDENT_DIRECTORY_FORBIDDEN` (property not covered by the access rule),
    `42501 INVOICES_VIEW_FORBIDDEN` (`DUES` without invoice read access), `22023 INVALID_FILTER`,
    `22023 INVALID_SORT`.
- `fn_student_finance_counts(p_property_id uuid) RETURNS jsonb`: `{ total, applicant, verified, active,
  notice_given, moved_out, rejected, archived, owes_dues }` (live students; `archived` apart; `owes_dues`
  null without invoice read access). Same `42501 STUDENT_DIRECTORY_FORBIDDEN`.
- `fn_student_finance_name(p_student_id uuid) RETURNS text`: one name (null when not visible); used by SQL.

Row columns (labels and directory): `student_id, tenant_id, property_id, full_name, admission_number,
status, is_archived, archived_at, has_portal_account, allocation_id, allocation_status, start_date,
end_date` (`actual_end_date` else `expected_end_date`), `room_number, bed_code, fee_plan_id,
rent_snapshot_paise, deposit_snapshot_paise, has_open_allocation`. The stay is the bed-holding
allocation (`PENDING_AGREEMENT`, `PENDING_PAYMENT`, `ACTIVE`, `NOTICE_GIVEN`), else the latest live one.
Room / bed labels are part of the finance identity (they print on invoices) and do not need
`rooms_beds_view`. No contact, guardian, KYC, academic or photo column exists in any output.

#### Policies (behaviour change on deploy)

- `students`: `"students accountant read"` (tenant-wide) is dropped. New `"students accountant granted
  read"`: an Accountant reads full rows only for a property where one of the student-facing module keys
  (`students_*`, `attendance_*`, `complaints`, `gate_passes_*`, `visitors_*`, `gate_events`,
  `mess_menus`) is explicitly `true` (ops modules still need the rows). Every other `students` policy is
  unchanged.
- `guardians_select_scoped`: Super Admin, self (`profile_id = auth.uid()`), Hostel Admin and Warden as
  before; an Accountant only for guardians linked to a student of a property where a `students_*` key is
  granted.
- `student_guardians_select_scoped`: tenant-wide read only for an active, **unrevoked** HOSTEL_ADMIN or
  WARDEN (review fix 2026-12-08; was any active role, so a STUDENT / PARENT role holder read every
  family's links); students read their own student's links (`is_own_student`), parents their own links
  (own guardian row), Super Admins all; an Accountant only for students of a property where a
  `students_*` key is granted.

#### SQL consumers redefined

- `fn_aging_invoices`: `student_name` from `fn_student_finance_name` (unchanged output).
- `fn_add_student_charge`: resolves the student through `fn_student_finance_labels` (not archived);
  otherwise identical (permission checks, idempotency, audit).

#### Clients

| Surface | Before B25 (or not deployed) | With `B25` |
|---|---|---|
| `students(...)` embeds on invoices, payments, refunds, deposit ledger, dashboard, PDFs | RLS returns them | Hostel Admin / Warden: unchanged (no extra call). Finance-only Accountant: embed is `null`, then filled from `fn_student_finance_labels` (web `fillStudentEmbeds` in `src/lib/student-finance-directory.ts`; mobile `fillStudentEmbeds` in `src/features/finance/student-labels.ts`). |
| Student name search on finance lists | `students.ilike(full_name)` | Base table first; empty → directory search (live + archived). |
| Accountant Students list, counts, one student | direct `students` + allocations read | web: `StudentsWorkspace` with `source = "finance"` (no phone / guardian columns, no "added" activity); mobile: `useAccountantStudents` / `useAccountantStudentCounts` / `useAccountantStudent` on the RPCs. |
| Deposit ledger student picker | direct read | directory `ACTIVE`, `NAME`, 100 per page (email not shown). |
| Receipt / invoice PDF | name, admission number, phone, email | finance-only Accountant: name and admission number only. |

Mobile wrappers: `fetchStudentFinanceLabels`, `fetchStudentFinanceDirectory`,
`fetchStudentFinanceCounts` in `src/lib/db.pending.ts` (`callPendingRpc`, `NotDeployedError` on PGRST202).

### BWR-1 / BWR-5: revoked roles and warden guardian scope, migration

Migration `20261208092600_revoked_roles_and_warden_guardian_scope.sql` (Phase 7 QA follow-up,
2026-12-08). Deploy after `20261208092500`.

- **BWR-1, revoked means inactive.** A BEFORE INSERT / UPDATE trigger on `role_assignments` forces
  `is_active = false` whenever `revoked_at` is set. A backfill applies it to existing rows (0 live rows
  on 2026-12-08). Every legacy helper that only checks `is_active` therefore honours a revocation:
  `has_tenant_role`, `has_operational_permission_property`, `can_view_students`,
  `warden_can_read_property`, the `guardians` relink guard and others. Reinstating someone means
  clearing `revoked_at`, which `fn_activate_my_invites` and the web staff screens already do.
- **BWR-5, wardens see guardians only at their own properties.** This follows the students rule
  (`can_view_students`: an active, unrevoked WARDEN assignment for that property or tenant-wide, with
  `students_view` not switched off).
  - `student_guardians`: a warden reads a link when they can view its student and writes it when they
    can edit it (`students_edit`).
  - `guardians`: a warden reads (with `students_edit`, also updates or deletes) a guardian linked to
    such a student. A guardian with no link row yet is visible to the tenant's wardens, so
    create-then-link and `INSERT ... RETURNING` still work. A warden may insert a guardian in their
    tenant.
  - Hostel Admins stay tenant-wide. Accountants keep the B25 rules. Parents, students and Super Admins
    are unchanged.
  - Blocks: students RLS is property-level, so a block-scoped warden gets exactly the property-level
    guardian access. Guardian access is never wider or narrower than student access.
  - Helpers, both caller-only with no user-id argument: `fn_warden_student_access(_student_id uuid,
    _permission text)` (`students_view` or `students_edit`) and `fn_warden_guardian_access(_guardian_id
    uuid, _permission text)`. New index: `student_guardians(guardian_id)`.
- **`fn_staff_upsert_guardian(_student_id uuid, _full_name text, _phone text, _email text default null)
  returns uuid`.** SECURITY DEFINER; granted to authenticated and service_role.
  - Allowed callers: Super Admin, the tenant's Hostel Admin, or a warden with `students_edit` on the
    student's property. Anyone else, or an unknown student id, gets `42501` with hint
    `GUARDIAN_WRITE_DENIED`. A blank name or phone gets `22023` with hint `GUARDIAN_INVALID`.
  - It returns the tenant's oldest live guardian with that exact (already normalised) phone, filling in
    a missing email only, or creates one. It returns the id only. The caller then links it through
    `student_guardians`.
  - This keeps the tenant-wide "same phone = same guardian" de-duplication now that a warden cannot
    read a sibling's guardian at another property. Web `savePrimaryGuardian` (updateStudentDetails) and
    `confirmStudentAdmission` use it.
  - Mobile staff screens that save a primary guardian must call it instead of selecting
    `guardians` by phone.
- **Capability key:** `BWR5`.
- **Tests (`rls_tests.sql`, "Phase 7 QA follow-ups"):**
  - revoked-only rows stored inactive, and a revoked warden reads no guardians, links or students;
  - wrong-property guardian, link, update, link-insert and delete all denied, while own-property ones
    are allowed;
  - a block-scoped warden has parity with students;
  - cross-tenant denied, and a parent cannot see another family;
  - the RPC re-uses the guardian, never duplicates or overwrites it, and is denied for wrong-property,
    cross-tenant, accountant, student and anon callers.

### BWR-6: legacy permission helpers answer only about the caller, migration

Migration `20261208092700_private_role_helpers.sql` (follow-up to BWR-4, 2026-12-08). Deploy after
`20261208092600`.

- **Problem.** 92 SECURITY DEFINER helpers in `public` take the user to check as their first argument
  (`has_tenant_role(_user_id, …)`, `is_super_admin(_user_id)`, `can_view_*`, `can_student_*`,
  `can_guardian_*`, `is_guardian_of_student`, `get_user_role(p_user_id, …)`, …). Any signed-in user
  could call them over `/rest/v1/rpc` about any other user and learn who holds which role, or which
  parent is linked to which student.
- **Fix.**
  - Each implementation moves unchanged to a new schema, `private`, which the Data API does not expose.
    RLS policies reference functions by OID, so every existing policy follows and keeps working.
  - The public names stay, with the same arguments and results, as SECURITY INVOKER wrappers. A client
    (`anon` / `authenticated`) gets the real answer only when the first argument is its own
    `auth.uid()`; otherwise `false` (`NULL` for `get_user_role` and
    `fn_complaint_comment_author_role`). Triggers, SECURITY DEFINER functions, `service_role` and cron
    may still ask about anyone, so notification fan-out is unchanged.
  - Generated types do not change.
- **Mobile impact.** Only the "resolved by" complaint label asked about another user
  (`is_super_admin(resolved_by)`). It now calls
  **`fn_complaint_resolved_by_support(_complaint_id uuid) returns boolean`** (SECURITY INVOKER;
  authenticated and service_role). It is true when a complaint the caller can read was resolved by a
  Super Admin, and false otherwise, including for an unreadable complaint. `fetchResolvedBySupport` in
  `src/features/complaints/queries.ts` falls back to the old call on `PGRST202`. Every other mobile
  helper call already asks about the signed-in user.
- **Rules for new backend work.**
  - A helper that takes a user id goes in `private`, and policies call `private.fn(auth.uid(), …)`.
  - A public function never takes a user id to check; it reads `auth.uid()` itself.
  - Never `CREATE OR REPLACE` one of the public wrappers with a helper body. Change `private.<name>`
    instead.
- **Capability key:** `BWR6`.
- **Tests (`rls_tests.sql`, "Legacy role-helper oracle"):**
  - no client-callable definer helper with a user id is left in `public`, and the 92 implementations
    are in `private`;
  - a client asking about itself gets the same answer as before, and gets `false` / `NULL` when asking
    about someone else (admin, student and anon callers);
  - `postgres` and `service_role` may still ask about anyone;
  - RLS reads still work for students and wardens;
  - the warden-reply notification still reaches the student through the definer trigger;
  - `fn_complaint_resolved_by_support` is scoped to readable complaints: owner yes, staff-resolved no,
    other student, cross-tenant and anon denied.

### SEC-A: security hardening, migration

Migration `20261208092800_security_hardening.sql` (production audit, workstream A, 2026-12-09). Deploy
after `20261208092700`. No capability key: no client switches paths, and no RPC signature changes, so
generated types do not change.

- **`complaints.resolved_by` is stamped by the database.** New trigger `trg_complaints_stamp_resolved_by`
  (BEFORE INSERT OR UPDATE): a client INSERT stores `NULL`; an UPDATE that moves the complaint into
  `RESOLVED` stores the caller (`auth.uid()`); any other client UPDATE keeps the old value. Definer RPCs,
  `service_role` and `postgres` pass through.
  - The student / parent column guard (`fn_complaints_guard_self_update`) now also covers `resolved_by`
    and `created_by`. A student or parent who sends either gets the existing error
    `'Students may not modify staff-controlled complaint columns'` (no hint).
  - Mobile impact: none. Mobile never sends `resolved_by` on create, and the staff resolve paths
    (mutations and B22) already write the acting user, which the trigger repeats.
- **`fn_complaint_resolved_by_support(_complaint_id)`** (BWR-6) now answers `true` only for a complaint
  whose status is `RESOLVED` or `CLOSED` and whose `resolved_at` is set, and that was resolved by a Super
  Admin. An open or reopened complaint is always `false`. Signature unchanged; `fetchResolvedBySupport`
  needs no change.
- **KYC uploads (`kyc-documents` bucket).** The `"kyc student self write"` INSERT policy now binds the
  path to the student row: `{tenant_id}/{property_id}/students/{student_id}/{TYPE}/{file}`, where
  segments 1, 2 and 4 must equal the tenant, property and id of the student whose `profile_id` is the
  caller. Mobile `features/student/kyc/upload.ts` already builds this path from the student row. A path
  with another tenant or property, or a malformed segment, is refused (the error may be `42501` or
  `22P02`, depending on which policy Postgres evaluates first; treat both as "upload refused"). Reads
  are unchanged.
- **Receipts bucket.** The staff write / update / delete policies are dropped: only the service-role
  Edge Functions (`_shared/receipt.ts`) write receipt files. The bucket accepts `text/html` and
  `application/pdf` only, at most 2 MiB. Mobile never writes this bucket (it renders receipts on the
  device), so nothing changes. The SELECT policy changes again in PRM1 (see below).
- **`swap_allocation_bed(p_allocation_id, p_new_bed_id)`.** Re-created with a caller check: the tenant's
  Hostel Admin, the service role, or a warden who holds `allocations_edit` and whose write scope covers
  both the old and the new bed. Anyone else gets `42501 'Not authorized to swap this allocation's bed'`
  (no hint). Not callable by `anon` any more. Mobile does not call it.
- **`advance_allocation_after_signing(p_agreement_id)`.** Re-created with a caller check: the signer of
  the SIGNED agreement (`signed_by_user_id = auth.uid()`), the tenant's Hostel Admin, staff with
  `can_edit_allocations`, or the service role. Anyone else gets `42501`. B4 (`accept-agreement`) signs
  with the student's JWT first, so it keeps working.
- **Server-only from now on:** `fn_retry_failed_notifications()` (`service_role` / cron; overlapping
  runs claim rows with a 5-minute lease so the same row is never queued twice) and the new
  `fn_cleanup_rate_limits()` (cron job `rate-limits-cleanup`, every 15 minutes, at most 50,000 expired
  rows per run).
- **`fn_provision_tenant(p_hostel_name)`.** No longer executable by `anon` / `PUBLIC`. The name is
  trimmed and must be 2–120 characters (`22023`); the trimmed name is stored. Web only.
- **`20261208092700` edited in place (same change):** nested helper calls inside the moved `private`
  helpers now call `private.<fn>` directly (an assertion fails the migration if any `public.<helper>(`
  call is left), and every function in `private` loses `PUBLIC` EXECUTE (explicit grants to `anon`,
  `authenticated` and `service_role` stay).
- **Rule (corrects BWR-6):** only SECURITY DEFINER code (including definer triggers), `service_role` and
  cron may ask a public wrapper about another user. A SECURITY INVOKER trigger or function runs as the
  client role, gets `false` / `NULL` for anyone but `auth.uid()`, and must call `private.<fn>` directly.
  Every new `private` function needs its own `REVOKE ALL … FROM PUBLIC` plus explicit GRANTs.
- **Tests (`rls_tests.sql`, sections "20261208092700 follow-ups" and "20261208092800 §1–§8"):** no
  `private` function executable by `PUBLIC`; no nested `public.<helper>(` call left; bed swap allowed
  for admin and an in-scope warden with `allocations_edit`, denied otherwise; retry worker not callable
  by clients; `resolved_by` stamping and the student / parent guard; the support label answers only for
  RESOLVED / CLOSED rows (the "Legacy role-helper oracle" fixtures `..cc71` / `..cc72` are now
  `RESOLVED`); agreement advance caller check; provision-tenant grants and name bounds; rate-limit
  cleanup; receipts read-only for clients; KYC path bound to the student (a malformed path is refused,
  any error).

### RLS-PERF: set-based RLS helpers on the hot tables, migration

Migration `20261208092900_rls_performance.sql` (production audit, workstream B, 2026-12-09). Deploy after
`20261208092800`. No capability key and **no client change**: every rewritten policy returns exactly the
same rows as before (proved in the migration comment and checked by the RLS-PERF tests).

- **Problem.** The SELECT / ALL policies on `students`, `attendance`, `invoices`, `payments`,
  `complaints`, `gate_passes` and `allocations` called several SECURITY DEFINER helpers once **per row**
  (`can_view_students(auth.uid(), tenant_id, property_id)`, …). At 2–5k concurrent users this was the
  largest database cost of every list and realtime check.
- **Fix.**
  - Six new set helpers in `private`, each SECURITY DEFINER, STABLE, `search_path ''`, with **no user-id
    argument** (each reads `auth.uid()` itself, so it can only describe the caller):
    `rls_my_tenant_ids(app_role)`, `rls_my_property_scopes(text)`, `rls_my_block_scopes(text)`,
    `rls_my_student_ids(text)`, `rls_my_guardian_student_ids(text)` and `rls_my_conversation_ids()`.
    EXECUTE is revoked from `PUBLIC` / `anon` and granted to `authenticated` / `service_role`.
  - Hot policies become `tenant_id IN (tenant-wide scopes) OR (tenant_id, property_id) IN (property
    scopes)` (or `student_id IN (...)`, `conversation_id IN (...)`), which Postgres runs once per
    statement as a hashed SubPlan. Rewritten: the seven tables above, plus `gate_events`, `messages`,
    `conversations` and `conversation_participants`, and the inline parent EXISTS branches
    (`att_parent_read`, `"complaints parent read"`, `gp_parent_read`, `ge_parent_read`,
    `"allocations parent read"`). The duplicate `"students admin read"` policy is dropped (the identical
    `"students admin write"` ALL policy remains).
  - Every other public and storage policy gets the InitPlan wrap: `auth.uid()` becomes
    `(SELECT auth.uid())`, and a one-argument helper called with it is wrapped too. Policy count,
    referenced functions and logic are asserted unchanged inside the migration.
  - Complaint-media storage helpers add an indexable `id = public.try_uuid(segment)` next to the
    unchanged text comparison (same accepted paths).
  - 12 new indexes (gate events by pass, complaint comments, tenant memberships, deposit ledger and
    refunds by student, property list sorts on payments / invoices / refunds / complaints,
    `students(profile_id)`).
- **Invariant for future helper edits (not enforced by the database).** The set helpers enumerate the
  caller's own `role_assignments` / `students` / `guardians` / `conversation_participants` rows and
  re-check each candidate with the existing helper. That is only equivalent while every helper they call
  keeps the shape `EXISTS (role_assignments ra WHERE ra.user_id = caller AND ra.tenant_id = T AND
  (ra.property_id IS NULL OR ra.property_id = P) [AND (ra.block_id IS NULL OR ra.block_id = B)] AND
  <conditions on ra columns and constants only>)` (or `students.profile_id = caller`,
  `guardians.profile_id = caller`, an active participant row). A condition on another table, or treating
  a NULL property as a wildcard, silently changes access on these tables. Each shape-bound helper carries
  a `RLS-PERF shape (20261208092900):` COMMENT, and RLS-PERF-4 asserts the marker.
- **Deploy note.** The migration takes ACCESS EXCLUSIVE / SHARE locks on hot tables with
  `lock_timeout` 15 s. Apply in a quiet window; it is idempotent, so a timed-out run can simply be re-run.
- **Mobile impact.** None. Keep querying through RLS as today.
- **Tests (`rls_tests.sql`, section "RLS performance"):** RLS-PERF-1 compares, for 35+ fixture users
  (admin, tenant-wide and block-scoped wardens, accountant, students, parents incl. portal off,
  unlinked and guardian soft-deleted, revoked staff, Tenant B), the rows visible under the new policies
  with the old per-row predicates on every rewritten table; RLS-PERF-2/3 cover the storage helpers
  (canonical vs upper-case / braced / malformed paths, with positive controls); RLS-PERF-4 asserts no
  hot-table SELECT / ALL policy still calls a per-row helper or references `guardians` /
  `student_guardians`, and that every shape-bound helper carries the COMMENT marker.

### RT1: in-app inbox over a private Broadcast topic, migration and client change

Migration `20261208093000_notifications_broadcast.sql` (production audit, workstream D1, 2026-12-09).
Deploy after `20261208092700`.

- **Problem.** Every signed-in shell (web and mobile) held a `postgres_changes` subscription on
  `public.notifications`. For each write, Realtime runs one filter query per open subscription, so one
  property-wide notice (about 1,000 in-app rows) times about 5,000 sessions stalls every other realtime
  stream.
- **Server side.**
  - Trigger `trg_notifications_broadcast` (AFTER INSERT OR UPDATE OF `read_at`, only when
    `channel = 'IN_APP'` and `recipient_user_id` is set; an UPDATE sends only when `read_at` really
    changed) calls `realtime.send` through `private.fn_notifications_broadcast()` (SECURITY DEFINER,
    EXECUTE revoked from every client role). A broadcast failure never fails the notification write.
  - **Topic:** `user:<recipient_user_id>` (private). **Event:** `notification`.
  - **Payload (ids only, no PII):**

    ```json
    { "id": "uuid", "event_type": "COMPLAINT_RESOLVED", "op": "INSERT|UPDATE", "complaint_id": "uuid?" }
    ```

    `op: "UPDATE"` means `read_at` changed (read on another tab or device; a dismiss stamps `read_at`
    before deleting the row, so it is covered). `complaint_id` is present only when
    `payload->>'complaint_id'` is a uuid. There is no DELETE message.
  - Policy `"rt1 user inbox topic receive"` on `realtime.messages`: FOR SELECT TO authenticated, only
    `extension = 'broadcast'` and `realtime.topic() = 'user:' || auth.uid()`. There is **no INSERT
    policy**, so no client can publish to any private topic.
  - **Capability key:** `RT1`.
- **Client contract (both apps).**
  1. Read capability `RT1` once. Without it (or when the read fails) keep the `postgres_changes` fallback,
     now narrowed to `event: 'INSERT'` on `notifications` with `recipient_user_id=eq.<uid>`.
  2. With `RT1`: `await supabase.realtime.setAuth()`, then
     `supabase.channel('user:' + uid, { config: { private: true } }).on('broadcast', { event:
     'notification' }, handler).subscribe()`.
  3. Validate the payload with Zod and treat it **only as a hint**: refetch the inbox / badge (and, for
     `op: "INSERT"`, that event type's domains) through RLS. Never render anything from the payload
     itself; a forged or replayed message must not be able to show data.
  4. One inbox channel per session. Close it on sign-out or user change.
- **Mobile implementation.** `src/lib/notifications.ts` `useNotificationsRealtime`: waits for
  `useBackendCapability('RT1')`, shares one reference-counted channel per (mode, user) across hook
  instances (release delayed 1.5 s), waits for the previous `removeChannel` and drops a stale channel on
  the same fixed topic before reopening, and debounces a burst to one inbox refresh (300 ms). `op:
  "UPDATE"` refreshes the inbox only; `op: "INSERT"` also refreshes that event type's domains. `RT1` was
  added to `BackendCapabilityKey`. Every local dismiss path calls `afterNotificationsDismissed(qc)`, which
  invalidates every notifications key (inbox, bells and the icon badge `unreadCount`); before `RT1` a
  dismiss on another device shows up only on the next refetch. The channel is gated by the app-active
  lifecycle (`src/lib/app-active.ts`, `useRealtimeGate`): it closes about 30 s after the app leaves the
  foreground and reopens with one catch-up refetch on resume.
- **Web implementation.** `src/lib/notifications.ts` (capability read with `staleTime: Infinity`,
  payload schema `src/schemas/notification-broadcast.ts`, coalesced bell refetch; the
  `COMPLAINT_RESOLVED` toast re-reads the row by id through RLS).
- **Owner step after both clients ship RT1** and older mobile builds have aged out (they still bind
  `postgres_changes`): `ALTER PUBLICATION supabase_realtime DROP TABLE public.notifications;` and
  `ALTER TABLE public.notifications REPLICA IDENTITY DEFAULT;`. Not part of the migration on purpose.
- **Tests (`rls_tests.sql`, section "D1 / RT1"):** a user receives only its own topic (another
  student's topic, a Tenant B admin and anon get nothing), clients cannot publish to any private topic,
  the trigger sends one message per IN_APP insert and per real `read_at` change (SMS rows and updates
  that leave `read_at` unchanged send nothing), the payload is ids only, and the trigger function is
  SECURITY DEFINER in `private` and not executable by clients. The blocks skip with a NOTICE when
  `realtime.messages` has no partition for the day.

### WQ1: web query RPCs, migration

Migration `20261208093100_web_query_rpcs.sql` (production audit, workstream D2, 2026-12-09). Deploy after
`20261208092700`. **Capability key:** `WQ1` (informational: clients detect each RPC by `PGRST202` /
`42883` and keep their old path). Built for the web; listed here because mobile may adopt the
attendance and chat RPCs (optional, not required for v2).

- **`fn_attendance_day_roster(p_property_id uuid, p_date date, p_block_id uuid DEFAULT NULL, p_search
  text DEFAULT NULL, p_status text DEFAULT NULL, p_limit integer DEFAULT 200, p_offset integer DEFAULT 0,
  p_floor_id uuid DEFAULT NULL, p_room_id uuid DEFAULT NULL) RETURNS jsonb`.** SECURITY DEFINER;
  authenticated, service_role. Replaces the 7-argument B24 version (dropped; the two new arguments are
  trailing defaults, so 7-argument positional or named calls still resolve).
  - Returns `{ total, counts: {<day status>: n, …}, rows: [...] }`. `counts` cover the block / floor /
    room / search-filtered set before `p_status`; `total` is after `p_status`; `rows` is one page ordered
    by `full_name, id` (`p_limit` 1–1000).
  - Rows add `floor_id`, `write_block_id`, `can_mark` and `can_clear`, which mirror the web rights
    resolver (Hostel Admin everything; otherwise `can_*_attendance` per stay block).
  - Search matches name, admission number or room number; LIKE wildcards are matched literally.
  - Residents are returned only when the caller may read the property's students (Hostel Admin,
    `can_view_students`, or the Accountant granted-read rule); otherwise the roster is empty.
    `OUT_PASS` and its pass details appear only when the caller may read gate passes and gate events.
    A Super Admin gets no shortcut (matches the attendance policies).
  - Errors: `28000 NOT_AUTHENTICATED`, `22023 ATTENDANCE_DATE_REQUIRED` / `ATTENDANCE_STATUS_INVALID`,
    `P0002 PROPERTY_NOT_FOUND`, `42501 ATTENDANCE_FORBIDDEN`.
- **`fn_attendance_daily_counts(p_property_id uuid, p_from date, p_to date) RETURNS TABLE(att_date date,
  attended bigint, absent bigint, on_leave bigint)`.** SECURITY DEFINER; authenticated, service_role. One
  mark per student per day (DAILY first, else the latest), counting only marks the caller may read; at
  most 367 days (`22023 ATTENDANCE_RANGE_TOO_LARGE`; a bad range is `ATTENDANCE_RANGE_INVALID`).
- **`fn_my_attendance_scope(p_property_id uuid) RETURNS jsonb`** `{is_admin, unassigned: {view, create,
  edit, delete}, blocks: [{id, view, create, edit, delete}]}`. Caller-only; lists only blocks where the
  caller has at least one right.
- **`fn_my_conversations(p_conversation_type text DEFAULT 'PARENT_WARDEN', p_limit integer DEFAULT 50)
  RETURNS TABLE(conversation_id, last_read_at, updated_at, last_activity_at, student_id,
  student_full_name, last_message_body, last_message_at, unread_count)`.** SECURITY INVOKER
  (conversation / message RLS applies); authenticated, service_role. The caller's open conversations,
  newest activity first (`last_activity_at = GREATEST(updated_at, newest message)`, because the existing
  bump trigger does not move `updated_at` for a parent's message), with the latest message and an unread
  count capped at 100. `p_limit` 1–500. This is the RPC the mobile staff inbox needs to stop sharing one
  300-message window across a page of conversations.
- **Web only:** `fn_collection_totals(p_property_id, p_today_start, p_week_start, p_month_start)`
  (SECURITY INVOKER, exact paise), `fn_pending_role_hint(p_user_id)` (service_role only), and the indexes
  `idx_guardians_phone_norm`, `idx_students_phone_norm`, `idx_payments_property_paid_at`.
- **Mobile adoption (optional, follow-up):** `src/features/staff/attendance/queries.ts` (buildDayRows,
  trend) can call the 9-argument roster and the daily counts; `src/features/staff/messages/queries.ts`
  and `src/features/parent/chat.ts` can use `fn_my_conversations`. Gate each on `PGRST202` and keep the
  current path as the fallback.
- **Tests (`rls_tests.sql`, section "D2: web query RPCs"):** grants (service-role-only role hint, anon
  denied everywhere), the 7-argument roster call still works, roster rights per block and cross-tenant
  denied, a Warden with `attendance_view` but no `students_view` gets an empty roster, no `OUT_PASS`
  without gate-pass rights, Super Admin gets no roster or counts, daily counts limited to readable marks
  and capped at 367 days, collection totals under payments RLS, conversations limited to participants
  (a revoked parent link lists nothing).

### EDGE-C: Edge Function support (payments, notifications), migration and EF changes

Migration `20261208093200_edge_support.sql` plus Edge Function edits (production audit, workstream C,
2026-12-09). **Deploy the Edge Functions first** (each keeps working before and after the migration),
then the migration after `20261208092800`. No capability key; response envelopes keep their `error`
key, so neither client changes.

- **`fn_record_gateway_payment(p_provider text, p_order_ref text, p_payment_ref text, p_amount_paise
  bigint, p_mode text, p_payload jsonb) RETURNS jsonb`.** SECURITY INVOKER, **service_role only** (the
  Razorpay webhook). One transaction: lock the invoice, then the order; insert the payment idempotently
  (`uniq_payments_provider_ref`); mark the order PAID; cancel the invoice's other open orders; activate a
  PENDING_PAYMENT allocation only when the invoice was still payable. Returns `{outcome: 'ORDER_NOT_FOUND'}`
  or `{outcome: 'RECORDED' | 'DUPLICATE', payment_id, needs_reconciliation, reason, overpaid_paise,
  allocation_activated}` with `reason` `invoice_not_payable | exceeds_balance | stale_order | null`.
  Money is always recorded; a flagged capture gets `payments.metadata.needs_reconciliation`, an
  `audit_logs` row and an in-app `PAYMENT_NEEDS_RECONCILIATION` alert to the property's Hostel Admins
  and Accountants, who refund through the normal maker-checker flow.
- **Webhook dedupe key.** `webhook_events.event_id` for payment events is now
  `'<payment_id>:<event_type>'` (for example `pay_X:payment.captured`). Event types other than
  `payment.captured`, `refund.processed` and `refund.failed` are stored as `SKIPPED` ('event type not
  handled'). A lookup or insert error returns 500 so Razorpay retries.
- **`payment_orders` cancellation.** Open (CREATED / PENDING) orders of an invoice become `CANCELLED`
  when a non-gateway payment (cash, manual, simulated) is captured on it
  (`trg_payments_stale_payment_orders`) and when the invoice is voided or soft-deleted
  (`trg_invoices_cancel_open_orders`). A cancelled order's `idempotency_key` gets the suffix
  `:cancelled:<id>`; `razorpay-create-order` retires a finished holder's key (`:retired:<id>`) on a
  `23505`.
- **`razorpay-create-order`.** A paid invoice, or a payable one with a balance of 0 or less, returns
  `400 'Invoice already paid'`; a deleted invoice or one not in ISSUED / PARTIALLY_PAID / OVERDUE /
  PARTIALLY_REFUNDED returns `409 'This invoice can no longer be paid online.'`; a provider timeout is
  `504`, other provider failures `502`. Mobile already maps 400 "already paid" to paid and other 409s to
  a generic message.
- **Notification outbox.** `fn_dispatch_notification` sends the first 10 external messages of a
  transaction directly and queues the rest as `NOTIFY_EXTERNAL` `background_jobs`;
  `fn_retry_notification` queues retries the same way. `send-notification` `action: 'drain_outbox'`
  (cron `notify-dispatch`, every minute, single-flight) sends them paced per channel
  (`NOTIFY_EMAIL_PER_SECOND` 2, `NOTIFY_SMS_PER_SECOND` 5, `NOTIFY_WHATSAPP_PER_SECOND` 5) and backs off
  on 429. `fn_sweep_stuck_notifications` (cron `notification-stuck-sweep`, every 10 minutes, at most 500
  rows) turns SMS / WhatsApp / email rows stuck PENDING for 15 minutes into FAILED so the retry worker
  picks them up. In-app rows are unaffected, so the inbox and RT1 do not change.
- **Push priority.** `trg_background_jobs_push_priority` gives critical push jobs priority 1 and gate
  events (`GATE_%`, `LATE_ENTRY`, `VISITOR_GATE`) priority 2, so they are claimed before notice
  broadcasts. `push-dispatch` sends in paced concurrent waves (500 messages per second or less) and loops
  bounded rounds per run.
- **`fn_payment_capture_health(p_days integer DEFAULT 7)`.** Service-role monitor: rows of kind
  `WEBHOOK_FAILED`, `WEBHOOK_STUCK` (RECEIVED for over 15 minutes) and `ORDER_PAID_NO_PAYMENT`. No cron;
  the owner wires it into monitoring.
- **Other EF changes:** `send-sms-hook` refuses numbers outside `SMS_ALLOWED_COUNTRY_CODES` (default
  `91`; +91 numbers must be `^91[6-9]\d{9}$`) and adds a per-number daily cap (15 per day) next to the
  existing 5 per 10 minutes; every provider call has a timeout (10 s, MSG91 4 s in the hook);
  `generate-receipt` is rate limited (`receipt:{user}` 120 per 600 s, `receipt-self:{user}` 20 per
  600 s; `429` when limited, `503` when the limiter fails) and a student / guardian caller gets the
  stored receipt instead of a re-render and re-notification; internal error text no longer reaches
  clients; every function imports `npm:@supabase/supabase-js@2.112.2` instead of `esm.sh`.
- **Tests (`rls_tests.sql`, section "Workstream C", C1–C10):** grants, capture / duplicate / unknown
  order, stale order and exceeds-balance flags with audit and alerts (no cross-tenant leak), void
  cancels orders, outbox threshold and retry-once, push priority, stuck sweep, key retirement, the
  capture monitor and single-flight dispatch.

### CMP1: complaints are immutable; priority is set by the database, migration

Migration `20261209090000_complaints_immutable_auto_priority.sql` (owner decision 2026-12-09).
**Capability key:** `CMP1`. The RPC change is in the "CMP1 amendment" under B22; this section covers the
triggers and the classifier.

- `trg_complaints_immutable_content` (BEFORE UPDATE) refuses a change to any content column with
  `42501 COMPLAINT_IMMUTABLE`, for every caller with a JWT (students, parents, staff, Super Admins, Edge
  Functions, definer RPCs). Status, assignee, resolution, reopen / close stamps, SLA stamps, rating and
  soft delete still change through their existing paths.
- `trg_complaints_auto_priority` (BEFORE INSERT) sets `priority` with
  `fn_complaint_classify_priority(title, description, category default)` for every insert. A priority
  sent by a client is ignored. `fn_complaint_set_sla_due` now only sets `sla_due_at`, from the final
  priority.
- **Classifier rules (tightened 2026-12-09, whole-word matching on title + description):**
  - hard emergencies are always `URGENT`: fire, smoke, sparks, short circuit, electric shock, exposed
    wires, gas leak; harassment, assault, fights, ragging, stalking; theft, break-in, intruder, security
    breach; injury, bleeding, unconscious, food poisoning, "many students vomiting"; flooding, burst
    pipe, lift stuck, collapse. Negated forms ("no fire, just a burnt smell", "not an emergency") are
    removed first, except safety fittings ("no fire extinguisher" stays a safety issue);
  - finance words (deposit, refund, fee, invoice, payment, receipt, fine, charges, dues, rent, bill,
    GST, UPI, deducted, penalty) count as a `MEDIUM` match, stop "unsafe / danger / emergency" and an
    unscoped outage from escalating, and cap the category default at `MEDIUM`. A hard emergency still
    wins ("fee money stolen" is `URGENT`);
  - power and water outages are graded by scope: hostel-wide → `URGENT`; a whole floor / block / wing
    → `HIGH`; one fixture ("one socket", "a bulb", "my room's bulb") → `MEDIUM` and caps the category
    default at `MEDIUM`; a room / bathroom / named floor → `HIGH`; no scope → power `URGENT`, water
    `URGENT` only with supply / since / tank-empty wording, otherwise `HIGH`;
  - examples: "Security deposit refund pending" → `MEDIUM` (even under the URGENT "Security" category);
    "No power in one socket" → `MEDIUM`; "No water in entire hostel since morning" → `URGENT`; "No security
    guard at the main gate at night" → `HIGH`; "Please add paneer to the Sunday menu" → `LOW`.
- **Mobile:** no client copy of the rules. Create forms show the "set automatically" note
  (`PriorityAutoNote`) instead of a picker; staff detail and list show Assign / Reassign (B22) and the
  status moves only. See the B22 amendment for the patch keys.
- **Tests (`rls_tests.sql`, section "CMP1"):** student, parent, warden, Hostel Admin and service role
  are refused content changes; assigning, resolving, rating, soft delete and SLA-breach marking still
  work; a client-sent priority is replaced; the classifier cases (including every example above); anon
  cannot call the classifier; B22 refuses title / priority / SLA changes; a session without a JWT may
  correct content; deleting a room still nulls `room_id`. The B22 block now expects
  `COMPLAINT_IMMUTABLE` for title and SLA changes.

### PRM1: staff permission catalog and the Warden Cash collection toggle, migration

Migration `20261209090100_staff_permission_catalog.sql` (owner decisions 2026-12-09: "an Accountant does
finance, a Warden runs the hostel", amended by "keep wardens' cash collection as an optional toggle").
**Capability key:** `PRM1`. Runs last in the batch.

- **One catalog, three copies.** `private.staff_permission_catalog()` (DB) = web
  `src/schemas/staff-permissions.ts` = mobile `src/features/permissions/staff-catalog.ts` (46 rows:
  Warden 32 keys, 19 on by default; Accountant 14 keys, 9 on). Change all three together.
- **One rule for every staff check** (`has_finance_permission`, `has_role_permission`,
  `has_operational_permission_property` / `_scope`): Hostel Admin always; a Warden or Accountant only for
  a key in their own catalog, explicit boolean wins, absent key = role default; any other key is denied.
  Helper signatures are unchanged.
- **Trigger on `role_assignments` (BEFORE INSERT / UPDATE):** a key outside the role's catalog →
  `22023 STAFF_PERMISSION_NOT_IN_ROLE_CATALOG`; a non-empty bag is stored complete, a bag equal to the
  defaults is stored as `'{}'`; staff keys on other roles are refused.
- **Warden Cash collection (optional, both off by default):**
  - keys `invoices_view` ("View dues", read-only) and `payments_create` ("Collect");
  - dependency: `payments_create = true` needs `invoices_view = true`, else `22023`, hint
    `STAFF_PERMISSION_REQUIRES_KEY` (checked on the complete bag, so `{"payments_create": true}` alone is
    refused). `invoices_view` alone is allowed;
  - nothing else in finance: no `payments_view`, invoice create / edit / void, refunds, fee plans,
    deposit ledger, payment edit / delete or finance reports;
  - **scope is the property, not the block:** the finance helpers ignore `block_id`, so a block-scoped
    Warden with the toggle sees and collects every invoice of the property (open owner question, §6);
  - a toggled Warden records only through B12 (`record-cash-payment` → `fn_record_cash_payment`); the
    receipt is generated server-side and reaches the student and guardians.
- **Raw writes closed (section 5):** INSERT policies `payments_staff_insert`, `dep_ledger_staff_insert`
  and `porders_staff_insert` are dropped (for Accountants too; no client used them), and
  `activate_allocation(uuid)` is `service_role` only. `porders_student_insert` is dropped by web migration `20261226090000` (orders are inserted only by `easebuzz-create-order`).
- **Receipt access (section 6 and the `_shared/receipt.ts` fix):** storage `receipts_finance_select`
  now needs `can_view_payments` (Hostel Admin, an Accountant with `payments_view`) or, for someone who may
  record payments there, the receipt of a payment they recorded themself (`private.is_payment_recorder`;
  the file name is the payment id). In `generate-receipt`, the B12 fallback for a caller who cannot read
  the payment now also requires `payments.recorded_by = caller`; any other payment returns the same
  `404`. An Accountant with `payments_view` off reads only receipts of payments they recorded.
- **Data step:** keys outside the role's catalog are stripped and audited (`ROLE_PERMISSIONS_NORMALIZED`,
  `removed_keys`); a Warden's cash-collection pair is kept as stored. Production read (2026-12-09): three
  active Wardens hold the pair and keep collection but lose the other 11 finance keys.
- **Mobile:** mirrors the catalog; `wardenCan(bag, "cash_collection")` requires both keys; the staff
  students model gives a toggled Warden dues and Record payment (`RecordPaymentSheet`,
  `canShareReceipt=false`); the warden web row "Collect payments" → `/warden/invoices` shows only with both
  keys. No permission editor on mobile, so mobile never meets the trigger hints.
- **Tests (`rls_tests.sql`, section "PRM1"):** blocks 1–20 (catalog, trigger, data step, replacements for
  the seven blocks PRM1 broke on purpose; 17–19 restore the Warden cash tests with the pair, 18b / 19b
  keep the Accountant variants) and PRM-CASH 21–25 (dependency rule, toggle on, property scope incl. a
  block-A Warden collecting from a block-B student, raw-write hardening incl. `activate_allocation`,
  receipt reads limited to the Warden's own collections).

### BED1: allocate a bed to an existing student, migration

Migration `20261209090200_reallocate_bed.sql` (owner, 2026-12-09: "there is no option to re-allocate a bed
to a specific student"). **Capability key:** `BED1` (informational; web calls the RPC first and falls back on
`PGRST202` / `42883`). Web only: mobile has no allocation editor (V2-PLAN §9, Allocations stays web-only).

- `public.fn_allocate_student_bed(p_student_id, p_bed_id, p_fee_plan_id, p_start_date, p_rent_snapshot_paise,
  p_deposit_snapshot_paise, p_billing_cycle_day, p_notice_period_days, p_expected_end_date, p_lock_in_until,
  p_request_id)`, SECURITY DEFINER, `authenticated` + `service_role`. One transaction: allocation
  `PENDING_AGREEMENT` + `SENT` agreement + `agreement_id` link + audit row; a `MOVED_OUT` student returns to
  `VERIFIED`. `ACTIVE` is still reached only by signing and paying, as for a new admission.
- **Who:** Hostel Admin of the tenant, or staff with `allocations_create` whose write scope covers the bed's
  property and block. A missing student and a forbidden one both get `42501 ALLOCATION_FORBIDDEN`.
- **Rules:** student live and APPLICANT / VERIFIED / ACTIVE / NOTICE_GIVEN / MOVED_OUT with no open
  allocation (`STUDENT_HAS_OPEN_ALLOCATION`: use Change bed); bed live, VACANT, in an ACTIVE room of the
  student's property; fee plan ACTIVE in the same property. Student row then bed row locked.
- **Idempotency:** `allocations.client_request_id` (unique per tenant). An identical replay by the same user
  returns `replayed: true`; any changed field fails `23505 IDEMPOTENCY_KEY_REUSED`.
- **Tests:** `rls_tests.sql`, section "BED1".

### GPM1: gate pass manual code, migration and Edge Function change

Migration `20261209090300_gate_pass_manual_code.sql` (owner, 2026-12-09: manual entry needed the Pass ID and
QR token, which the student never sees). **Capability key:** `GPM1`.

- **Code:** 8 Crockford base32 characters (40 random bits), shown `XXXX-XXXX`; input is normalised (case,
  spaces, `-`, O→0, I/L→1). Stored only as `gate_passes.manual_code_hash` = HMAC-SHA256 under the per-database
  key in `private.gate_pass_code_keys` (forced RLS, no policy, every grant revoked). A QR rotation that does
  not set a new code clears it (trigger `trg_gate_passes_clear_manual_code`).
- **Issue:** `public.fn_issue_gate_pass_codes(p_pass_id, p_qr_token_hash)` (SECURITY INVOKER, runs under the
  caller's RLS) stores the QR hash and the code MAC in one UPDATE and returns `{gate_pass_id, pass_number,
  status, manual_code}`; the plaintext code exists only in that response. Student web and mobile show the pass
  number and code with Copy buttons next to the QR.
- **Scan:** `public.fn_scan_gate_pass_by_code(p_pass_number, p_code, p_direction, p_idempotency_key,
  p_device_id)` (SECURITY DEFINER) looks the pass up only inside the caller's gate scope (Hostel Admin, or
  `can_manage_gate_events` + `can_edit_gate_passes` for the block), then runs the same scan as the QR path
  (`private.gate_pass_scan_apply`, `service_role` only, method `MANUAL`). A wrong pass or code **returns**
  `{"error_code":"GATE_PASS_CODE_INVALID"}` so the failure count commits; 10 misses per 15 minutes per caller
  raise `GATE_MANUAL_RATE_LIMITED`. `fn_scan_gate_pass` is unchanged for callers.
- **Edge:** `gate-scan` also accepts `{pass_number, code, direction, idempotency_key, device_id?}`.
- **Clients:** web and mobile warden manual entry ask for pass number + code while `GPM1` is present, and keep
  the old Pass ID + QR token form otherwise. Mobile: `src/features/staff/gate/` (`ManualScanSheet`,
  `scan-runner`), `src/features/gate-pass/` (student code card). If `gate-scan` is not yet redeployed, both
  apps call the RPC directly (mobile then sends no guardian late-entry SMS, as with the QR fallback).
- **Tests:** `rls_tests.sql`, section "GPM1".

### B18: Admin support replies, RPC (may slip to v2.1)

- **Signature:** `fn_add_support_ticket_reply(p_ticket_id uuid, p_message text) RETURNS public.support_ticket_messages`.
  SECURITY DEFINER. Grant: authenticated.
- **Ports:** `addSupportTicketMessage` (`support-ticket.functions.ts`), Hostel Admin branch.
- **Logic:**
  1. Check `uid`, then the ticket (`P0002 TICKET_NOT_FOUND`).
  2. `has_tenant_role(uid, ticket.tenant_id, 'HOSTEL_ADMIN')`; otherwise `42501 TICKET_FORBIDDEN`.
  3. Ticket status not `CLOSED` (`23514 TICKET_CLOSED`).
  4. `btrim(p_message)` 1–5000 (`22023 MESSAGE_INVALID`).
  5. Insert with `tenant_id = ticket.tenant_id` (never from the client), `author_id=uid`,
     `is_internal_note=false`.
- **Same migration:** tighten `support_ticket_messages_insert_scoped` with
  `and exists (select 1 from support_tickets t where t.id = ticket_id and t.tenant_id = support_ticket_messages.tenant_id)`.
  Today an admin can attach a message row with their own `tenant_id` to another tenant's `ticket_id`.
- **Reads:** direct RLS, as today (`support_tickets_select_scoped`, `support_ticket_messages_select_scoped`).
  Close a ticket with the existing `fn_close_own_support_ticket(p_ticket_id)`.
- **Implementation notes (backend lane, 2026-12-07; the reply RPC is unchanged, one read RPC added):**
  - *(As implemented)* "btrim" trims the same whitespace set as JS `String.prototype.trim` (zod `.trim()`),
    including NBSP / ideographic space, and the **trimmed** text is stored. `NULL` → `MESSAGE_INVALID`.
    Length is counted in code points.
  - *(As implemented)* No notification and no ticket status change on reply, because the web reply path
    does neither. A `RESOLVED` ticket can still be replied to (web: "reply if it doesn't work").
  - *(As implemented)* The RPC is the Hostel Admin path only; a Super Admin gets `TICKET_FORBIDDEN` and keeps
    using the web.
  - **Added (optional for mobile):** `fn_support_ticket_thread(p_ticket_id uuid) RETURNS TABLE (id uuid,
    ticket_id uuid, author_kind text, author_name text, is_mine boolean, message text, created_at timestamptz)`.
    SECURITY DEFINER, STABLE. Grant: authenticated. Same `TICKET_NOT_FOUND` / `TICKET_FORBIDDEN` checks as
    the reply RPC (no `CLOSED` check). Internal notes are never returned. Oldest first.
    `author_kind`: `SELF` (caller; own name), `TENANT_ADMIN` (someone who holds or held any role in the
    ticket's tenant; their `preferred_name` or `full_name`), `SUPPORT` (anyone else, and any current or
    former Super Admin; `author_name` is always `'Hostylia support'`). Use it instead of the direct
    `support_ticket_messages` read when the thread should show a colleague's name; `profiles` is self-only
    under RLS. The direct read still works (labels: `author_id = me` → "You", else "Hostylia support",
    as the web does today). Attachments stay a direct `documents` read keyed by message `id`
    (`owner_type = 'SUPPORT_TICKET_MESSAGE'`).
  - Migration: `20261208091800_support_ticket_reply.sql`. Tests: `supabase/tests/rls_tests.sql`, section
    "B18".

---

## 3. Security findings found while writing this contract

These are **pre-existing**. They are not in plan §1's S1–S3 list. Nothing was exploited or tested
against live data; each is inferred from policies, grants and triggers read via introspection.

| ID | Severity | Finding | Handling in this contract |
|---|---|---|---|
| S4 | **Critical** | `role_assignments` has UPDATE policy `"self activate role_assignments"` (`using/with check user_id = auth.uid()`), and `authenticated` has UPDATE on every column. The only UPDATE triggers guard `employee_id` and `permissions->complaint_reopen_override`. So any signed-in user with any assignment row (for example a student) can set their own `role='HOSTEL_ADMIN'`, `tenant_id`, `property_id=null`, `permissions`, or undo `is_active=false`/`revoked_at`. `tenant_memberships` has the same pattern (`"self activate tenant_memberships"`): a suspended or revoked member can set `status='ACTIVE'`. | B5a: `fn_activate_my_invites()` replaces both policies; the web switches to it. **Recommend deploying this first, ahead of B20**, independent of mobile. |
| S5 | Medium | `check_rate_limit` is granted to `anon`. Anyone can exhaust another person's `otp:+91…` bucket and block their login for 10 minutes (with B6, the `otp-hook:` bucket too, i.e. every OTP path; QA BWR-2). | **Fixed (2026-12-08, Phase 7):** web `sendPhoneOtp` now calls it through a service-role client, and migration `20261208092500_revoke_check_rate_limit_from_clients.sql` revokes EXECUTE from `PUBLIC, anon, authenticated`. Deploy the web change before or with that migration (otherwise web phone OTP fails with "permission denied"). |
| S6 | Low | `gate_pass_approvals` policy `gpa_insert_by_actor` only checks `approver_user_id = auth.uid()`. Any user can add fake approval rows to any pass id. | Follow-up: once web uses B2, restrict the insert to `can_edit_gate_passes` or admin, or revoke the insert. |

S3 (accountant tenant-wide student reads) is **fixed by B25** (decision D-S3): finance-only Accountants read no `students`, `guardians` or `student_guardians` rows and use the finance identity RPCs, scoped to their properties. None of the items above widens it.

---

## 4. RLS test checklist (`supabase/tests/rls_tests.sql`)

For each item, add pairs that cover each applicable case:

- same tenant allowed;
- cross-tenant denied;
- wrong property denied;
- wrong block denied;
- relationship-gated (guardian flags);
- self-access;
- revoked or suspended access.

The per-item "RLS tests" lines above are the minimum. B23 adds a self-only table
(`notification_preferences`) and a staff-read ledger (`gate_pass_escalations`); its section in
`rls_tests.sql` covers self, cross-tenant, revoked, suspended, wrong-property and relationship cases.
B24 adds staff directory (self, wrong property, student, parent, cross-tenant, anon, revoked, former
assignee), roster (admin, block scope, wrong property, student, cross-tenant, anon), guardian link
reviews (admin read, no direct writes, warden / other-tenant resolve denied, reason required, RELINK),
refund replay, `PAYMENT_RECEIVED` relationship gating (portal off, unlinked) and complaint status audit.
B25 (section "S3 / B25") covers: finance-only Accountant sees zero `students` / `guardians` /
`student_guardians` rows and no phone; labels for own property only (other property and other tenant
denied); directory / counts on another property or tenant → `42501`; search by phone finds nothing; no
PII column in any RPC result; the internal helper is not callable; revoked Accountant denied; Accountant
with a `students_*` grant reads rows, guardians and links of that property only; Accountant with an ops
grant reads rows but no guardians / links; Hostel Admin, Warden, parent and student reads unchanged;
parent / student / other-tenant admin get no labels; anon denied; `fn_aging_invoices` names and
`fn_add_student_charge` (own property OK, other property / tenant `P0002`).

*(2026-12-09)* The production-readiness and owner-decision sections are merged into `rls_tests.sql`:
SEC-A ("20261208092700 follow-ups" and "20261208092800 §1–§8"), "RLS performance" (RLS-PERF-1..4:
old-vs-new visibility for same tenant, cross-tenant, wrong property, wrong block, parent flags, self and
revoked users), "Workstream C" (C1–C10), "D1 / RT1", "D2: web query RPCs", "PRM1" (blocks 1–20, with
18b / 19b) plus PRM-CASH 21–25, and "CMP1". The seven older blocks that PRM1 broke on purpose were
replaced by PRM1 blocks 14–20, the "Legacy role-helper oracle" fixtures are now `RESOLVED`, and the B22
block expects `COMPLAINT_IMMUTABLE`. **The suite has only been parse-checked; it has not been run
against a database.** Running it is an owner step, on a local stack only: `supabase db reset`, then
`psql "<local db url>" -v ON_ERROR_STOP=1 -f supabase/tests/rls_tests.sql`. It is a psql script, not pgTAP,
so `supabase test db` is not the right runner, and it must not run against production (the seed writes into
`auth.users`). See `docs/V2-RELEASE.md` §4.1.

After each backend batch:

1. Regenerate types from the live project, using the Supabase MCP `generate_typescript_types`.
2. Copy them to mobile `src/lib/db.types.ts` (D10).

---

## 5. Mobile fallback while not deployed

### 5.1 Detection

| Surface | "Not deployed" signal |
|---|---|
| RPC | `error.code === 'PGRST202'` ("Could not find the function … in the schema cache") |
| Table / view | `error.code === 'PGRST205'` (or `'42P01'`) |
| Edge Function | `FunctionsHttpError` with `context.status === 404` **and** a body that is not our envelope (no `ok` field; the gateway body is like `{"code":"NOT_FOUND","message":"Requested function was not found"}`). Verify the exact gateway body once on a branch. |
| Policy or trigger | key missing from `backend_capabilities` (§0.6) |

Mobile wraps each item in `src/lib/backend-capabilities.ts`, which returns `available | unavailable` per
key. It caches a negative result for the session, then re-probes on the next app start.

### 5.2 Per-item behaviour

| Item | If not deployed | Safe direct-RLS fallback? |
|---|---|---|
| **B0** | Treat every policy-only item as not deployed. | n/a |
| **B1** | Do not promise gate or KYC alerts in the UI. The inbox shows what exists. | n/a, nothing to call |
| **B2** | Direct update, which is today's mobile path with breakage #1 fixed: `update gate_passes set status, warden_approved_by, warden_approved_at / decision_reason where id and status in ('PENDING_WARDEN','PENDING_PARENT','DRAFT')`, select `expected_in_at`, then insert into `gate_pass_approvals` (`approver_type` from the resolved role). No SMS. | **Yes** (RLS `gp_warden_update`, `gp_admin_all`, `gpa_insert_by_actor`) |
| **B3** | Today's mobile path: client `sha256(token)` compared with `qr_token_hash`, insert `gate_events` (`idempotency_key 'gp:{id}:{dir}:{minute}'`, as web), update the pass. Apply the same OUT/IN state and expiry rules as the RPC. No guardian late SMS. Guardian in-app alerts depend on B1. | **Yes** (RLS `ge_warden_insert`, `gp_warden_update`) |
| **B4** | Do **not** sign directly: no invoice would be created, and the student would be stuck at PENDING_PAYMENT. Show "Signing is not available in the app yet" with a **Continue on web** button to the web student portal. | No |
| **B5 self** | Skip silently. An unlinked user lands on **Access pending** with the hint "Sign in once on the web to finish linking your account." | No |
| **B5a** (`fn_activate_my_invites`) | Direct updates (today's web behaviour): `update tenant_memberships set status='ACTIVE', joined_at=now() where user_id=uid and status='INVITED'`; `update role_assignments set is_active=true where user_id=uid and is_active=false and revoked_at is null`. Remove this fallback once `S4` is in `backend_capabilities`: the policies are dropped then. | Yes, until S4 ships |
| **B5 confirm_admission** | Hide "Link account"; show **Continue on web**. | No |
| **B6** | `supabase.auth.signInWithOtp({ phone: '+91XXXXXXXXXX' })` directly. Always normalize to `+91` first, so an alternate format never creates a second account. No pre-check; the hook still sends. | Yes |
| **B7** | Interim path. **Publish:** `audience_type` ALL, STUDENTS, PARENTS, WARDENS or ACCOUNTANTS; `channels = ['IN_APP']` only (provider availability cannot be checked). Insert with `status='SCHEDULED'`, `publish_at=now()`, `created_by=uid`. The 5-minute cron fans out. Tell the user "Goes out within 5 minutes". **CUSTOM:** individual students only (no blocks); insert the notice as `DRAFT`, insert `notice_recipients` rows (`"notice recipients staff insert"`), then update to `SCHEDULED`. **Edit, archive, cancel, delete, restore:** direct updates with web's phase rules (author or admin RLS), except changing a CUSTOM recipient list. **Audience pickers:** blocks via direct `blocks` reads; student search via direct `students` reads (warden RLS). | **Yes**, reduced |
| **B8** | If an OPEN `PARENT_WARDEN` conversation for the child already exists and the parent can read it (RLS), open it. Otherwise show "Chat is not available yet. Call the hostel office." with the office number. No chat push before the trigger ships. | Partial |
| **B9** | If the student has **no** REJECTED document of that type: direct `documents` insert (`"documents student self insert"`) after the storage upload. Otherwise show "Re-upload on the web". A direct insert cannot supersede the REJECTED row, which would keep the KYC gate closed. | Partial |
| **B10** | Rollback impossible. If photo 1 fails, keep the complaint, show "Complaint submitted, photo failed. Add it from the complaint", and let the student retry the upload from detail (`documents student complaint insert` still allows it). | Degraded, safe |
| **B11** | Hide edit; show **Continue on web**. A direct update would skip the audit, E.164 and uniqueness checks. | No |
| **B12** | Hide **Record cash**; show **Continue on web**. Money needs idempotency and audit; never call `record_manual_payment` directly. | No |
| **B13** | Keep the Phase-0 client filter: show only `audience_type in ('ALL','STUDENTS')`, plus `CUSTOM` notices where `notice_recipients` is readable (it is not for students, so hide CUSTOM). The filter is harmless after B13. | Client filter |
| **B14** | Parents: hide the photo picker in the complaint form, and hide photos on parent complaint detail. | n/a |
| **B15 leave** | Hide the parent **Leave** item. | n/a |
| **B15 contacts** | Show the office card from a direct `properties` read when RLS returns the row; otherwise hide the card. No on-duty warden. | Partial |
| **B16** | Skip token registration; no push. In-app inbox and realtime work as today. | n/a |
| **B17** | Unaffected. A multi-tenant parent may get `403 Forbidden` from `razorpay-create-order`; show "Payment is not available for this child yet. Contact the hostel office." | n/a |
| **B18** | Direct `support_ticket_messages` insert with `tenant_id` read from the ticket row, `author_id=uid`, `is_internal_note=false`. Allowed by the current RLS. | **Yes** |
| **B20** | Hide **Request refund** (D7). | No (the S1 hole is open) |
| **B21** | Call `fn_approve_refund` and always require a reason of at least 3 chars in the UI. Identical before and after. | Yes |
| **B23** | Hide the "Your choices" block on the Notifications screen (capability `B23` missing, or `NotDeployedError`). Admins keep today's alerts; nothing else changes. | n/a |
| **B24** | Staff names: `useAssignableWardens` falls back to the admin-only grant + roster reads (wardens see "Assigned staff"). Refund request: no `client_request_id` (the `inFlight` guard only). Realtime: only the core staff channel; the student complaint thread polls every 30 s. New event types simply never arrive. | Yes |
| **B25** | Before deploy the RPCs are missing (`NotDeployedError` / PGRST202) and the old policy is live: label fill returns nothing (embeds already work), the Accountant Students list, counts, detail and deposit-ledger picker use the old direct reads. Nothing to hide. | **Yes** (old policy) |
| **B22** | Hide **Edit / Assign**; show **Continue on web**. Reopen still works via the existing `fn_admin_reopen_complaint`. Warden-style status moves (IN_PROGRESS, RESOLVED with summary) stay available through the direct update used by the warden module. | Partial |
| **SEC-A / RLS-PERF / EDGE-C** | Nothing to detect or hide: same names, shapes and envelopes before and after. | n/a |
| **RT1** | Keep the `postgres_changes` inbox subscription, narrowed to `event: 'INSERT'`. Local dismisses refresh every notifications query through `afterNotificationsDismissed`; a dismiss on another device shows on the next refetch (pull, resume, new notification). | **Yes** (INSERT-only fallback) |
| **WQ1** | Keep the current device-side attendance roster / trend and chat list queries (mobile has not adopted the RPCs). | **Yes** (today's path) |
| **CMP1** | Create forms already send no priority (the column default MEDIUM becomes the category default); the note says "from the category". No content edit UI exists either way. | **Yes** |
| **PRM1** | The app resolves permissions from its own catalog copy, which matches the migration. Before deploy a legacy partial Warden bag can show fewer modules than the old DB allows (safe direction). A Warden's Record payment needs both cash keys and B12. | **Yes** |

---

## 6. Open points for the owner

1. **S4:** approve deploying B5a ahead of everything else. It changes web login (`activateMyInvites`) in
   the same change.
2. **B3:** OUT is refused on an already-ACTIVE pass (`GATE_PASS_ALREADY_OUT`). Web currently re-accepts
   it. Confirm the stricter rule.
3. **B8:** chat preview text in notifications and push (privacy).
4. **B15:** ROLE fallback entries never expose a warden's personal phone.
5. **B22:** property-scoped admin check (stricter than web's tenant-level check).
6. **B1.4:** a batch KYC upload collapses to one staff notification per 10 minutes.
7. **B11 (review 2026-12-07):** an in-scope warden can still change the phone of a guardian with no
   portal login yet (`profile_id is null`), and `fn_post_login_link` would then link whoever verifies
   that number. Web allows the same. Options: require HOSTEL_ADMIN for phone edits of unlinked
   guardians, or keep parity (every change is audited with before/after phone).
8. **B4 (review 2026-12-07):** a repeated "accept" never regenerates a first invoice once any invoice
   was issued for the allocation (stricter than web, which always regenerates).
9. **B16 (review 2026-12-07):** accepted risk that a known push token can be claimed by another account
   (see B16 RLS tests).
10. **Phase 6 audit (2026-12-08), `091900`:** behaviour change on deploy: a guardian whose portal access is
    off (link or account) no longer gets the in-app fee reminder (email / SMS unchanged), and no longer
    gets the B7 in-app notice row. Confirm.
11. **B23 (D-ADMIN-GATE, 2026-12-08):** escalation default 30 minutes with a per-property override
    (`properties.gate_pass_escalation_minutes`, 5..720) that has no UI yet; an accountant explicitly granted
    `gate_passes_edit` is not counted as an actor (admins still get the fallback, which errs on the side of
    telling someone).
12. **B24 (Collab, 2026-12-08) behaviour changes on deploy:** `COMPLAINT_RESOLVED` to admins becomes
    property-scoped; revoked or suspended staff stop getting complaint / leave / move-out / refund rows;
    the in-app `PAYMENT_RECEIPT` row is replaced by `PAYMENT_RECEIVED` (email / WhatsApp unchanged);
    `fn_complaint_validate_assignee` no longer re-validates an unchanged assignee. Confirm.
13. **B24 D-TAKEOVER:** RELINK is admin-only and needs a reason; the previous login loses that guardian
    record at once (no grace period). The review card lives on the web admin dashboard only.
14. **B24 roster RPC:** `fn_attendance_day_roster` ships unused; switching web / mobile roster screens to
    it (server pagination instead of the 2000-row device roster) is a follow-up that needs device QA of
    bulk marking.
15. **Web gate reject:** web now asks for a rejection reason (B2 requires one, like mobile). Confirm the
    extra step on the web gate desk.
16. **B25 (D-S3, 2026-12-08) behaviour changes on deploy:** a finance-only Accountant no longer sees
    student phone / email / guardian columns (web Students list, invoice / receipt PDF contact lines) or
    the "student added" activity; an Accountant with an ops or student module grant becomes
    property-scoped (was tenant-wide); room / bed labels become visible to finance-only Accountants via the
    RPCs (they print on invoices) even without `rooms_beds_view`, while the direct `rooms_beds_view`-gated
    embeds are unchanged. Confirm.
17. **Resolved (2026-12-08, review fix in `092200`):** `student_guardians_select_scoped` no longer lets
    STUDENT / PARENT role holders read every link row of their tenant; tenant-wide reads need an
    unrevoked HOSTEL_ADMIN / WARDEN assignment. Both portals only read their own links (web
    use-parent-profile, mobile parent profile), covered by the own-student / own-guardian branches.
    Device / browser regression pass of the parent and student profile screens still recommended.
18. **RT1 (2026-12-09):** once the web and mobile builds that use RT1 are live and older mobile builds
    have aged out, drop `public.notifications` from the `supabase_realtime` publication and set its
    replica identity back to DEFAULT (statements in the RT1 section).
19. **PRM1 Cash collection scope:** the toggle covers every student of the property, even for a
    block-scoped Warden. Accept, or refuse the pair on assignments with a `block_id` until block-scoped
    finance exists. No live Warden is block-scoped today.
20. **PRM1 data effect:** three live Wardens who held every finance key keep cash collection
    (`invoices_view` + `payments_create`) and lose the other 11 finance keys, including payment history.
    Tell them (and their Hostel Admins) before deploy.
21. **PRM1 raw finance INSERTs:** the staff INSERT policies on `payments`, `deposit_ledger_entries` and
    `payment_orders` are dropped for Accountants too (no client path used them). Confirm that stays.
22. **`record_manual_payment`** is still executable by `authenticated` (it keeps its own checks but has no
    idempotency key or audit row). Revoke it once B12 is live in every client.
23. **CMP1 priority:** automatic priority cannot be corrected after insert. Review the classifier
    examples in the CMP1 section and confirm the URGENT / HIGH lines.
