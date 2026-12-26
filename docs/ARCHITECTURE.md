# Hostylia Mobile — Architecture

Sibling Expo (React Native) client for the three mobile-first Hostylia roles: **Student**, **Parent**, and **Warden**. Same Supabase project as the web app at `D:\Projects\Hostylia\hostylia-residence-hub`. Hostel Admin, Accountant, and Super Admin remain web-only.

This document is the source of truth for how the mobile app is structured and how it talks to the backend. Product surfaces live in `PRODUCT.md`; conventions and hard rules in `RULES.md`; schema pointers in `SCHEMA.md`.

---

## 1. Position relative to the web

```
┌─────────────────────┐     ┌─────────────────────┐
│  Web (TanStack Start)│     │  Expo Hostylia      │
│  Admin / Accountant / │     │  Student / Parent / │
│  Super Admin (+ all) │     │  Warden             │
└──────────┬──────────┘     └──────────┬──────────┘
           │                           │
           └───────────┬───────────────┘
                       ▼
              Same Supabase project
         Auth · PostgREST+RLS · Realtime · Edge Functions · Storage
```

| Concern | Web | Mobile |
| --- | --- | --- |
| Auth | Supabase Auth (phone OTP + email/password) | Same |
| Authorization | Postgres RLS | Same — never trust client role checks |
| Privileged money / side effects | Edge Functions + some `createServerFn` with service-role | Edge Functions only (user JWT). No service-role in the app |
| User-JWT mutations (gate pass, complaints, attendance reads) | Often TanStack Start server fns | In-app `supabase.from()` / RPC modules under `src/lib/` |
| Session storage | Browser cookies / local storage via supabase-js | `expo-secure-store` adapter |
| UI | Tailwind v4 + shadcn | NativeWind v4 + Hostylia semantic tokens |
| Routing | TanStack Router file routes | Expo Router (`app/`) |

Anything on the web that today uses the **service-role** key (e.g. opening parent↔warden chat) must become a **SECURITY DEFINER RPC** or **Edge Function** before that screen ships on mobile. Do not port service-role patterns into Expo.

---

## 2. Stack (locked for v1 skeleton → feature work)

| Layer | Choice | Notes |
| --- | --- | --- |
| Runtime | Expo + Expo Router + TypeScript | EAS development builds (camera, push, UPI app hand-off); there is no payment SDK |
| Package manager | **bun** (preferred); npm fallback if Expo tooling fails | Match web repo habit |
| Styling | NativeWind v4 | Semantic CSS variables mapped from web `src/styles.css` |
| Motion | `react-native-reanimated` + `react-native-gesture-handler` only | No Moti, no Lottie in v1 |
| Lists | `@shopify/flash-list` for long lists; `ScrollView` for short screens | See RULES.md |
| Data | TanStack Query + `@supabase/supabase-js` | Online-only; no offline mutation outbox |
| Auth persistence | `expo-secure-store` | Session never in AsyncStorage plaintext |
| i18n | `i18next` + `react-i18next` | **English only** (D-EN, 2026-12-08; was `en` + `hi`): one mobile-owned `en.json` (do not import incomplete web locales), fixed `en`, en-IN formatting |
| Payments | Easebuzz hosted page in `react-native-webview` + `easebuzz-create-order` Edge Function (Easebuzz replaced Razorpay on 2026-12-17) | Success only when the server-recorded `payments` row exists |
| QR (later) | Student: SVG QR; Warden: `expo-camera` barcode | Payload `{ id, t }` — match web student gate-pass |

**Explicitly not in this app**

- TanStack Start / Vite / Nitro / `createServerFn`
- `SUPABASE_SERVICE_ROLE_KEY` or any `EXPO_PUBLIC_*` service-role leak
- Redis, Prisma, Next.js, Firebase
- Zustand in v1 (unless a real client-only need appears; web only uses it for Admin property switcher)
- OS push notifications in v1 (in-app `notifications` + Realtime only)
- Offline write queue / background sync

---

## 3. Folder shape

```
hostylia-mobile/
├── app/                      # Expo Router (file-based)
│   ├── _layout.tsx           # Root: providers, fonts, gesture/reanimated
│   ├── index.tsx             # Auth gate → role redirect or login
│   ├── login.tsx
│   ├── (student)/            # Student tab shell
│   │   ├── _layout.tsx       # Tabs + header Profile entry
│   │   ├── home.tsx
│   │   ├── fees.tsx
│   │   ├── gate-pass.tsx
│   │   ├── mess.tsx
│   │   ├── complaints.tsx
│   │   └── profile.tsx       # Opened from header (not a tab)
│   ├── (parent)/
│   │   ├── _layout.tsx
│   │   └── index.tsx         # Empty shell → overview later
│   └── (warden)/
│       ├── _layout.tsx
│       └── index.tsx         # Empty shell → daily brief later
├── src/
│   ├── lib/
│   │   ├── supabase.ts       # Client + SecureStore auth storage
│   │   ├── query-client.ts
│   │   ├── user-role.ts      # Port of web role resolution (mobile destinations)
│   │   └── role-redirect.ts  # Post-login destination helpers
│   ├── i18n/
│   │   ├── index.ts
│   │   ├── en.json       # the only locale (D-EN)
│   │   └── preference.ts # deletes the legacy saved-language key
│   ├── theme/                # Token notes / shared style helpers if needed
│   └── components/           # Shared RN UI (grow later)
├── docs/                     # ARCHITECTURE, PRODUCT, RULES, MEMORY, SCHEMA
├── global.css                # NativeWind + Hostylia semantic variables
├── metro.config.js
├── tailwind.config.js
├── babel.config.js
├── app.json / app.config.*
├── .env.example
└── package.json
```

Generated / tooling files (`node_modules`, `.expo`, etc.) stay gitignored.

---

## 4. Auth and SecureStore

1. User signs in with **phone OTP** or **email/password** (same Supabase Auth project as web).
2. Session is persisted via a custom supabase-js storage adapter backed by **`expo-secure-store`**.
3. On cold start, root layout restores session; if present, resolve role and route into the correct shell.
4. Logout clears SecureStore session and TanStack Query cache.

**Role resolution** (mirror web `RoleRedirect` / `useResolvedRole`, mobile destinations only):

1. `is_super_admin` RPC → show “use web app” / unsupported (not a mobile shell).
2. Active `tenant_memberships` + `get_user_role` RPC → `WARDEN` / `STUDENT` / `PARENT` shells; Admin/Accountant → unsupported on mobile.
3. Guardian phone match → Parent shell.
4. Else → access-pending style screen (later) or stay on login messaging.

Mobile post-login destinations (parity with web paths, Expo Router groups):

| Role | Web | Mobile |
| --- | --- | --- |
| STUDENT | `/student/home` | `/(student)/home` |
| PARENT | `/parent/overview` | `/(parent)` |
| WARDEN | `/warden/daily-brief` | `/(warden)` |
| HOSTEL_ADMIN / ACCOUNTANT / SUPER_ADMIN | web dashboards | Not supported — prompt to use web |

Never invent a seventh role. Role shells after login are UX only; **RLS remains the security boundary**.

---

## 5. TanStack Query

- One `QueryClient` at the root provider.
- Keys scoped by tenant / property / student id as features land (same spirit as web).
- Invalidate only affected queries after mutations.
- Clear the entire cache on logout.
- **No optimistic updates for finance mutations.**
- Online-only: failed network → error UI; do not queue writes locally in v1.

Prefer colocated `useQuery` / `useMutation` near screens or thin `src/lib/<domain>.ts` modules that call `supabase.from` / `.rpc` / `.functions.invoke`.

---

## 6. Realtime

Use Supabase Realtime subscriptions where the web already does for live ops (e.g. notifications bell, gate/complaint status), gated by the same RLS.

- Subscribe after auth; unsubscribe on logout / unmount.
- Prefer invalidating Query caches on Realtime events rather than maintaining a second parallel store.
- v1 notifications = in-app list + badge from `notifications` table (+ Realtime), not OS push.

---

## 7. Edge Functions (invoke with user JWT)

Call existing functions via `supabase.functions.invoke` — never reimplement webhook or receipt generation in the client.

| Function | Mobile use (when feature ships) |
| --- | --- |
| `easebuzz-create-order` | Start fee payment (Student / Parent with `can_pay_fees`) |
| `easebuzz-reconcile` | After checkout: ask the server to check the order with Easebuzz. Its answer only triggers a refetch |
| `generate-receipt` | Fetch / display receipt after paid |
| `send-notification` | Prefer server-triggered; client invoke only if web does for same flow |
| `easebuzz-webhook`, `easebuzz-refund` | **Never** call from the app: gateway → server, and staff refunds on web |

Payment success is **only** confirmed by the `payments` row the server writes after Easebuzz confirms (hash-verified, idempotent webhook, or the status check in `easebuzz-reconcile`), never by the checkout result alone.

---

## 8. What must not live in the app

- Service-role key, webhook secrets, Easebuzz key / salt, SMS provider secrets.
- TanStack Start server functions or any Node-only Hostylia web `*.functions.ts` imported into Expo.
- Full Admin / Accountant / Super Admin product surfaces.
- Decorative animation libraries beyond Reanimated + Gesture Handler.
- Raw hex color sprawl outside the token map in `global.css`.
- A second source of truth for schema (see thin `SCHEMA.md` + web `DB-SCHEMA.md`).
- Shared Zod monorepo package (deferred; duplicate carefully or copy schemas when needed).

---

## 9. Environment

| Variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | Project URL |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Anon / publishable key (RLS-enforced) |

Documented in `.env.example` with empty placeholders — never commit real secrets. Publishable key is public-by-design but still treated carefully; it is not a substitute for RLS.

---

## 10. Build / distribute (later)

- Skeleton: Expo Go acceptable.
- Native modules (camera, push, WebView config plugins): **EAS development builds**, not Expo Go.
- Store listings, deep links, and OS push are out of first pass.

---

## 11. Relationship checklist for contributors

Before porting a web screen:

1. Does it work with **user JWT + RLS** only? If it needs service-role, stop and add RPC/Edge Function on the backend first.
2. Is the role Student, Parent, or Warden? If not, it does not belong here.
3. Reuse table/RPC names from web `docs/DB-SCHEMA.md`; update thin `SCHEMA.md` usage list when you touch a new table.
4. Money stays **integer paise**; display via formatters.
5. Update `MEMORY.md` after meaningful work.
