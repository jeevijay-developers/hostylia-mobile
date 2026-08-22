# Hostylia Mobile

Expo (React Native) app for **Student**, **Parent**, and **Warden**. Shares the same Supabase backend as the web app (`hostylia-residence-hub`). Hostel Admin / Accountant / Super Admin stay on web.

See `docs/ARCHITECTURE.md`, `docs/PRODUCT.md`, `docs/RULES.md`.

## Requirements

- [bun](https://bun.sh) (preferred) or Node 20+ / npm
- Expo Go (skeleton) or later an EAS development build when Razorpay / camera land

## Setup

```bash
cd D:\Projects\Hostylia\hostylia-mobile
bun install
cp .env.example .env
```

Fill `.env`:

```env
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-anon-publishable-key
```

Never put `SUPABASE_SERVICE_ROLE_KEY` in this app.

## Run

```bash
bun start
# or
bun run android
bun run ios    # macOS only for simulator
bun run web
```

Typecheck:

```bash
bun run typecheck
```

## Repo layout

- `app/` — Expo Router (login, student tabs, parent/warden shells)
- `src/lib/` — Supabase (SecureStore), Query, role resolution
- `src/i18n/` — en / hi stubs
- `docs/` — architecture / product / rules / schema pointer / memory

## Notes

- First pass is a compiling skeleton: Student tabs are placeholders; Parent/Warden are empty shells.
- Build order after skeleton: Student → Parent → Warden.
