# Hostylia Mobile — Schema (thin pointer)

**Do not duplicate the full database schema here.**

Canonical schema, RLS helpers, RPCs, indexes, and storage rules live in the web repo:

`D:\Projects\Hostylia\hostylia-residence-hub\docs\DB-SCHEMA.md`

Also useful: web `docs/RULES.md` (platform conventions) and live migrations under `D:\Projects\Hostylia\hostylia-residence-hub\supabase\migrations\`.

When the mobile app starts using a new table, RPC, or bucket, **add it to the lists below** — still without cloning column definitions.

---

## Tables the mobile app will use

### Identity / tenancy

- `profiles`
- `tenant_memberships`
- `role_assignments` (via RPC / membership; prefer `get_user_role`)
- `guardians`
- `student_guardians`
- `students`
- `properties` (read; names and scoping)
- `blocks` / `floors` / `rooms` / `beds` (read for allocation display; Warden ops)

### Student lifecycle

- `admissions` (as needed for status)
- `allocations`
- `agreements`
- KYC-related document metadata tables as defined in web schema

### Finance

- `fee_plans` / fee plan assignments (as exposed to student/parent)
- `invoices`
- `payments`
- `receipts`
- `refunds` (read / status only if parent/student-visible on web)
- `deposit_ledger_entries` (if shown on web student/parent surfaces)

### Operations

- `attendance`
- `complaints` (+ messages/timeline tables per web schema)
- `gate_passes`
- `gate_pass_approvals`
- `gate_events`
- `visitors` (Warden)
- `mess_menus` / mess headcount-related tables per web
- `notices`
- `conversations` / `messages` (**blocked on mobile until service-role paths are replaced by RPC/Edge**)

### Platform

- `notifications`
- `idempotency_keys` (server/Edge only — app must not write arbitrarily)
- `background_jobs` (server only)

---

## RPCs the mobile app will call

| RPC | Why |
| --- | --- |
| `is_super_admin` | Detect unsupported Super Admin at login |
| `get_user_role` | Resolve STUDENT / PARENT / WARDEN / staff roles |
| `fn_provision_tenant` | **Do not use on mobile** (Admin signup path) |
| Gate / attendance / complaint helpers as documented in web schema | Port only user-JWT-safe RPCs when features ship |

Add rows here as mobile features land. Prefer RPCs already used by the web client with the user JWT.

---

## Edge Functions (invoke; not schema, but backend contract)

- `easebuzz-create-order`
- `easebuzz-reconcile` (after checkout; the `payments` row stays the only proof)
- `generate-receipt`
- `send-notification` (if client-invoked on web for same flows)
- Never invoke `easebuzz-webhook` or `easebuzz-refund` from the app

---

## Storage buckets

| Bucket | Mobile use |
| --- | --- |
| `kyc-documents` | Student (and Parent if web allows) private uploads/views |
| `agreements` | Signed agreement PDFs / evidence if applicable |
| Complaint / other private media buckets per web schema | When complaints media ships |

All private; never public KYC. Paths must remain tenant-scoped.

---

## Explicitly out of mobile scope

- Super Admin billing tables / impersonation flows
- Tenant provisioning / staff invite admin-only tables as primary UX
- Any table the web only mutates with service-role until an equivalent user-safe API exists

---

## Change process

1. Confirm table/RPC in web `DB-SCHEMA.md` + migrations.
2. Confirm RLS allows the mobile role with user JWT.
3. Add the name to this file’s lists.
4. Note the decision in `MEMORY.md`.
