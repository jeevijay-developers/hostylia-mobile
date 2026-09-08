---
name: msg91-automation
description: "Automate Msg91 tasks via Composio MCP (Tool Router). Always search tools first for current schemas."
requires:
  mcp: [composio]
---

# Msg91 Automation via Composio MCP

Automate Msg91 operations through Composio’s Msg91 toolkit via the Composio MCP server in Cursor.

**Toolkit docs**: [composio.dev/toolkits/msg91](https://composio.dev/toolkits/msg91)

> **Note:** Rube (`rube.app`) was discontinued (May 2026). Use Composio Connect MCP instead: `https://connect.composio.dev/mcp`.

## Prerequisites

- Composio MCP must be connected in Cursor (`COMPOSIO_SEARCH_TOOLS` / Tool Router tools available)
- Active Msg91 connection via Composio connection management with toolkit `msg91`
- Project local secret: `MSG91_AUTH_KEY` in `.env` (gitignored, **never** `EXPO_PUBLIC_`)
- Always search tools first to get current tool schemas — never hardcode slugs/args

## Project wiring (hostylia-mobile)

| File | Purpose |
|------|---------|
| `.env` → `MSG91_AUTH_KEY`, `MSG91_SENDER_ID` | Local/server secret (gitignored) |
| `src/lib/msg91-templates.ts` | DLT IDs + variable map; fill `msg91TemplateId` from dashboard |
| `src/lib/msg91.ts` | Flow / OTP helpers for Node / Edge Functions only |
| `scripts/msg91-smoke.mjs` | Auth smoke test (no SMS sent) |

Mobile UI must keep using Supabase Auth OTP until an Edge Function proxies MSG91.

## Setup (Cursor)

1. Ensure `~/.cursor/mcp.json` (or project `.cursor/mcp.json`) includes:

```json
{
  "mcpServers": {
    "composio": {
      "url": "https://connect.composio.dev/mcp"
    }
  }
}
```

2. Reload Cursor → **Settings → MCP** → click **Connect** next to Composio and complete browser auth.
3. Ask the agent to connect toolkit `msg91` and complete the MSG91 API-key auth link.
4. Confirm Msg91 connection status is **ACTIVE** before running SMS / WhatsApp / OTP workflows.

## Tool Discovery

Always discover available tools before executing workflows. Use the Composio meta-tools exposed by the MCP (names may be `COMPOSIO_*` or equivalent Tool Router tools — verify from the live MCP catalog):

1. **Search** for Msg91 use cases (SMS, WhatsApp, OTP, campaigns).
2. **Manage connections** for toolkit `msg91`.
3. **Execute** discovered tool slugs with schema-compliant arguments.
4. Include `memory: {}` (or the MCP’s required memory field) on multi-execute calls even when empty.
5. Reuse session IDs within a workflow; generate new ones for new workflows.

## Hostylia messaging automations (recommended targets)

| Automation | Channel | Msg91 capability (typical) |
|------------|---------|----------------------------|
| Login / OTP verify | SMS | Send OTP, Verify OTP, Resend OTP |
| Gate pass / attendance alerts | SMS Flow | Send SMS via Flow (V5) |
| Parent / guardian notices | WhatsApp (if enabled on Msg91 + toolkit) | Discover via search — may require WhatsApp API templates in Msg91 dashboard |
| Campaign / marketing blasts | Segmento | List Campaigns, Create User Events |

## Production (web + mobile)

SMS is **not** sent from the Expo client. Both platforms share Supabase Auth + Edge Functions:

| Path | Function | Template |
|------|----------|----------|
| Login / phone OTP | `send-sms-hook` | `AUTH_LOGIN_OTP` (`##otp##`, `##minutes##`) |
| Product SMS | `send-notification` | Mapped Flow IDs in `supabase/functions/_shared/msg91.ts` |

### Required Supabase secrets (hostylia-db)

Set in Dashboard → Edge Functions → Secrets (CLI may 403 without owner token):

```
MSG91_AUTH_KEY=<from MSG91 dashboard>
MSG91_TEMPLATE_ID=6a9eb6ac68ace313a608c543
MSG91_OTP_VAR=otp
MSG91_OTP_MINUTES=10
MSG91_SENDER_ID=JEEVJY
```

Keep `SEND_SMS_HOOK_SECRET` as already configured for Auth Send SMS hook.

### Deploy functions

```bash
cd hostylia-residence-hub
npx supabase functions deploy send-sms-hook --project-ref umznrrdqduynifpatslb --no-verify-jwt
npx supabase functions deploy send-notification --project-ref umznrrdqduynifpatslb
```

### Wired product SMS events

- Gate pass approved (web + mobile)
- Late entry to guardians (web + mobile)
- Admission approved (web)
- Staff access revoked (web)
- Fee overdue T+3 / T+7 (DB cron → `pay_overdue`)

Composio MSG91 MCP is optional for agent automation; production runtime uses Edge Functions + MSG91 Flow API directly.


## Known Pitfalls

- **Always search first**: Tool schemas change. Never hardcode tool slugs or arguments without searching.
- **Check connection**: Verify Msg91 shows ACTIVE before executing tools.
- **Schema compliance**: Use exact field names and types from search results.
- **WhatsApp**: Requires Msg91 WhatsApp channel + approved templates; toolkit coverage may differ from SMS — search before assuming a tool exists.
- **Pagination**: Check responses for pagination tokens and continue fetching until complete.

## Quick Reference

| Operation | Approach |
|-----------|----------|
| Find tools | Search tools with Msg91-specific use case (SMS / WhatsApp / OTP) |
| Connect | Manage connections for toolkit `msg91` |
| Execute | Multi-execute with discovered tool slugs |
| Bulk ops | Remote workbench / `run_composio_tool()` when available |
| Full schema | Get tool schemas for tools that return `schemaRef` |

---
*Powered by [Composio](https://composio.dev) — Msg91 toolkit*
