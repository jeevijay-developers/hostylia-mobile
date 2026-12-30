# Hostylia Mobile — Rules

Hard conventions for the Expo app. Prefer these over improvisation. When web and mobile disagree on product scope, **mobile hosts only Student / Parent / Warden**.

---

## 1. Security boundary

- **Postgres RLS is the real authorization layer.** Route groups, role redirects, and hidden tabs are UX only.
- Never trust a client-supplied `tenant_id` / `property_id` for authorization decisions; always derive from membership + server policies.
- Never ship or embed `SUPABASE_SERVICE_ROLE_KEY`. Only `EXPO_PUBLIC_SUPABASE_URL` + publishable/anon key.
- Do not call TanStack Start `createServerFn` endpoints from the web repo. Use `supabase.from`, `.rpc`, and `.functions.invoke` with the **user JWT**.
- If a web feature requires service-role today, **block the mobile port** until a SECURITY DEFINER RPC or Edge Function exists.
- Parent access is relationship-gated (`student_guardians` + flags + not unlinked). Never infer access from same property, surname, or phone alone beyond the established guardian identity flow.
- Student access is self-only.
- Storage paths remain tenant-scoped: `{tenant_id}/{property_id}/{entity_type}/{entity_id}/{file_id}`.

---

## 2. Roles

Exactly six platform roles exist in Hostylia. This app implements shells for **three**:

`STUDENT`, `PARENT`, `WARDEN`

Do **not** invent a seventh role. Do **not** build Hostel Admin / Accountant / Super Admin native UIs. Unsupported roles get a “use the web app” message.

---

## 3. Money and finance

- Store and transmit money as **integer paise** (`bigint` / number of paise). Never float/double for amounts.
- Currency is separate; default INR.
- Payment success is confirmed **only** by a `payments` row the server wrote after Easebuzz itself confirmed the payment (hash-verified webhook, or the gateway's status API through `easebuzz-reconcile`), never by the checkout page, its redirect or a function's answer alone.
- Never store card PAN/CVV/PIN.
- No optimistic UI for finance mutations.
- Do not label collections-only views as full P&L.

---

## 4. Data and networking

- TanStack Query for server state; clear cache on logout.
- Query keys scoped by tenant / property / entity as features land.
- **Online-only** in v1: no offline mutation outbox, no local write-ahead queue.
- FlashList for long lists (invoices, complaints, attendance rows, notifications). ScrollView/FlatList only for short, bounded screens.
- Prefer invalidating queries on Realtime events over duplicating state in ad-hoc stores.
- Zustand is **not** default; add only for genuine client-only cross-screen state (web precedent: Admin property switcher only).

---

## 5. UI and tokens (NativeWind)

- Use **semantic tokens** from `global.css` / theme (`background`, `foreground`, `primary`, `success`, `warning`, `destructive`, bed-status tokens, etc.).
- **No raw hex** in components (`#00696F`, `bg-[#...]`) and no one-off RGB literals for brand/status.
- Brand teal/cyan tokens are for **brand mark / decorative brand accents**, not for paid/occupied/resolved status fills.
- Status is always **color + icon**, never color alone.
- Prefer Hostylia semantic naming over inventing parallel token sets.
- Lucide (or Expo-compatible Lucide) for icons — no emoji as icons. Only exception: the Google "G" on its sign-in button (`googleBrand` tokens, fixed by Google's guidelines).

---

## 6. Motion

**Pages, sheets and dialogs change smoothly; nothing inside a page moves or bounces** (owner decision 2026-12-29).

- Pushed pages slide in with `PUSH_ANIMATION`, tabs and shells fade (`animation: "fade"`). Use the presets in `src/features/shell/header.tsx`; never `animation: "none"`.
- `Sheet` slides with an eased 260 ms timing, never a spring. A closed sheet is not mounted, so it cannot appear by itself. `appAlert` and toasts fade.
- No entrance animation, shimmer, sliding segment, scale or ripple inside a page. Press feedback is a tint or opacity change. Programmatic scrolls use `animated: false`. No `expo-image` `transition`.
- The keyboard must not resize or move a header or card: keep layouts fixed and scroll the focused field into view.
- Kept: loading spinners, pull-to-refresh, and direct finger tracking (sheet drag, row swipe, photo pinch).
- One exception: the launch logo (`src/design/launch/LaunchLogo.tsx`) plays once per cold start on `StartupScreen`. Reduce Motion shows the finished lockup.
- No Moti, no Lottie.

### Student surfaces

- Every student screen stands on the ambient ground: `GlassScreen`, or `AmbientGround` around the route when the header comes from the Stack (`useGlassPushedScreenOptions`). Shared primitives (`Card`, `Button`, `Text`, `TextInputField`, `ListRow`, ...) then draw themselves in the glass look; boxes a screen draws itself use `useInsetSurface()`.
- Cards and the tab bar have one even translucent fill and a rim: no sheen, no corner highlight, no shadow.
- Confirmations use `appAlert` from `@/design`, never the native `Alert`.

---

## 7. Lists (FlashList)

- Use `@shopify/flash-list` when the list can grow beyond a small fixed set (rough guide: more than ~20 dynamic rows, or any server-paginated feed).
- Provide stable `keyExtractor`.
- Estimate item sizes reasonably; avoid nesting VirtualizedLists.
- Paginate on the server; never load thousands of rows into memory “just in case”.
- Empty, loading, and error states are mandatory on list screens.

---

## 8. Auth and session

- Phone OTP, email/password and Continue with Google (same Supabase Auth project as web).
- Google sign-in is PKCE in the system browser (`src/features/auth/google-sign-in.ts`). Never set `flowType: "pkce"` on the shared client: it breaks password reset, which finishes on the web.
- Persist session with **SecureStore**, not AsyncStorage.
- Role redirect after login must match web destinations for the three mobile roles.
- Logout: sign out Supabase + clear SecureStore session + clear Query cache.

---

## 9. i18n

- **English only** (owner decision D-EN, 2026-12-08; supersedes the earlier en + hi rule). No second locale,
  no language switcher, no saved language, no device-locale detection, and every notification/push is English.
- Strings live in `src/i18n/en.json` — do not import the incomplete web locale files.
- User-visible copy goes through i18n `t()` keys; `node scripts/check-i18n-keys.mjs` (`check:i18n`) fails on
  any literal key missing from `en.json`.
- Dates, times and numbers use en-IN (`APP_LOCALE` / `useFormatters()` in `src/lib/format.ts`).

---

## 10. Code quality

- TypeScript strict; no `any` (use `unknown` + Zod at trust boundaries); no non-null `!` assertions; no `@ts-ignore` / `@ts-expect-error`.
- One Zod schema per entity when forms land; reuse for client validation.
- PascalCase components; boolean props as questions (`isLoading`); handlers as `onEvent`.
- Package manager: **bun** preferred.

---

## 11. Docs hygiene

- Keep `SCHEMA.md` thin — pointer + usage list only; full schema stays in the web repo.
- Update `MEMORY.md` after meaningful tasks (what changed, decisions, blockers, next step).
- Do not edit the Cursor plan file; decisions here and in MEMORY supersede stale plan checkboxes.
