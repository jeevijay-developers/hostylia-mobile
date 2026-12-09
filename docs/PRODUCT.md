# Hostylia Mobile — Product

Mobile product surface for **Student**, **Parent**, and **Warden** only. One app binary; after login the user lands in a **role shell**. Hostel Admin, Accountant, and Super Admin use the web app.

Build order after the skeleton: **Student → Parent → Warden**.

---

## 1. Role shells

| Role | Purpose | Chrome |
| --- | --- | --- |
| **Student** | Day-to-day living: fees, gate pass, mess, complaints, profile | 5 bottom tabs + Profile in header |
| **Parent** | Relationship-gated view of linked children | Empty shell in first pass; later child switcher + permission-gated sections |
| **Warden** | Property ops loop: brief, attendance, gate, complaints, mess | Empty shell in first pass; later bottom/side nav matching ops flow |

Unsupported roles (Admin / Accountant / Super Admin) see a clear “open Hostylia on the web” message — no fake seventh role, no partial Admin UI.

---

## 2. Auth and entry

- Phone OTP and email/password (same Supabase Auth as web).
- Post-login destinations (parity with web):
  - Student → `/(student)/home` (web: `/student/home`)
  - Parent → `/(parent)` (web: `/parent/overview`)
  - Warden → `/(warden)` (web: `/warden/daily-brief`)
- Access-pending / unmatched identity: later screen; skeleton may keep user on login with messaging.

---

## 3. Student shell (primary first-feature target)

### 3.1 Chrome

| Slot | Screen | Notes |
| --- | --- | --- |
| Tab | **Home** | Status summary, notices, shortcuts, agreement/KYC prompts |
| Tab | **Fees** | Invoices, pay (Razorpay later), receipts |
| Tab | **Gate Pass** | Request / show QR `{id,t}`, status |
| Tab | **Mess** | Today’s menu / headcount signals |
| Tab | **Complaints** | List + create + timeline |
| Header | **Profile** | Not a tab — personal info, KYC status, theme, logout |

### 3.2 Screen list (feature work, not all in skeleton)

| Screen | Intent |
| --- | --- |
| Home | Occupancy snapshot, outstanding fees teaser, open complaints, active gate pass, notices |
| Fees list / detail | Invoice lines in paise; pay CTA; receipt link |
| Gate pass list / request / active QR | SVG QR; approval state; expiry |
| Mess | Menu for date; dietary notes if present |
| Complaints list / detail / create | Categories, SLA-aware status, media later |
| Profile | Name, bed/room, guardians (read), documents status |
| Agreement accept (gate) | Click-wrap if allocation `PENDING_AGREEMENT` |
| KYC upload / status (gate) | Private `kyc-documents` bucket |

### 3.3 Student gates (must enforce in product UX; RLS still authoritative)

1. **Agreement** — If allocation / agreement state requires acceptance (`PENDING_AGREEMENT` or unsigned agreement), block operational tabs (or show blocking modal) until click-wrap accept is recorded (method `CLICK_CONSENT` on web; same evidence fields).
2. **KYC** — If property/tenant requires KYC and documents are missing/rejected, surface persistent Home/Profile CTA; may soft-block some actions per property policy (match web behavior when porting).
3. **Self-only** — Student never sees other students’ data; queries scoped to own `students` / `profile_id` linkage via RLS.

---

## 4. Parent shell

### 4.1 First pass

Empty home shell only (“Parent overview coming soon”) so routing and role redirect work.

### 4.2 Later product

- **Child switcher** when multiple `student_guardians` links exist.
- Access only when link has `portal_access_enabled` (where applicable), `unlinked_at is null`, and guardian linkage — never infer from surname/phone alone beyond the established guardian match used at login.
- **Permission flags** from `student_guardians` (see web `src/lib/parent.ts`):

| Flag | Gates |
| --- | --- |
| `can_view_attendance` | Attendance history / today status |
| `can_view_complaints` | Child’s complaints |
| `can_view_gate_events` | Entry/exit / gate event feed |
| `can_approve_gate_pass` | Approve/reject gate pass requests |
| `can_pay_fees` | Pay invoices for child (Razorpay) |

Hide or disable UI when flag is false; never rely on hiding alone for security (RLS must deny).

### 4.3 Screen list (later)

Overview, Fees (if `can_pay_fees`), Attendance, Gate, Complaints, Notices, Messaging (only after backend RPC/Edge exists for service-role paths).

---

## 5. Warden shell

### 5.1 First pass

Empty home shell (“Warden daily brief coming soon”).

### 5.2 Daily loop (target product)

Warden’s day centers on the **Daily Brief**, then drill into modules:

1. **Daily Brief** — KPIs: present/absent, open complaints, pending gate passes, visitors, mess readiness.
2. **Attendance** — Mark / review by room/block (online-only in v1; no offline outbox yet).
3. **Gate** — Approve passes; scan Student QR with camera (`{id,t}`); visitors.
4. **Complaints** — Triage, assign, resolve within property/block scope.
5. **Mess** — Menu visibility / headcount ops as on web.
6. **Students** — Assigned-scope profiles (read/edit per web Warden rules).

Property/block scoping must match web `has_property_access` / `has_block_access` expectations.

### 5.3 Screen list (later)

Daily brief, Attendance, Gate (list + scanner), Complaints, Mess, Student list/detail, Notices, Notifications bell.

---

## 6. Cross-cutting product rules

- **Notifications v1:** In-app only (`notifications` + Realtime + bell/banner). No OS push in first product slice.
- **i18n:** English only (D-EN, 2026-12-08): strings from mobile `en.json`; new copy lives here, not by importing web JSON.
- **Money display:** Format from integer paise; never float math in UI logic.
- **Status UX:** Color + icon together; status colors use semantic tokens, never brand teal as a status.
- **Online-only:** Clear empty/error states when offline; no silent local mutation queues.

---

## 7. Out of first pass (skeleton)

Full Student fees/complaints/mess implementations, Razorpay SDK, camera scan, Parent permission UI, Warden brief widgets, OS push, offline attendance, Moti/Lottie, Admin native, shared Zod package with web.

---

## 8. Build order

1. **Skeleton** (this pass) — docs, Expo Router shells, auth client, tokens, i18n stubs.
2. **Student** — Home + Profile + gates, then Fees, Gate Pass, Mess, Complaints.
3. **Parent** — Child switcher + flag-gated screens.
4. **Warden** — Daily brief + attendance + gate camera + complaints.

Update `MEMORY.md` when each slice starts/ships.
