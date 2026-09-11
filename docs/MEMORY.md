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

---

## Session log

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
