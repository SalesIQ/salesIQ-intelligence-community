# Microsoft Outlook / Entra (email + calendar sync)

Optional. Provides Outlook email send/receive and calendar sync via Microsoft Graph.

## Setup

1. Go to <https://entra.microsoft.com> → **App registrations → New registration**.
2. Name: "SalesIQ" (or your fork's name). Supported account types: **Single-tenant** if internal use, **Multitenant** if you want any Microsoft user to log in.
3. Redirect URI: **Web**, `http://localhost:3000/api/auth/microsoft/callback` (and your production URL).
4. After creation, copy **Application (client) ID** and **Directory (tenant) ID**.
5. Certificates & secrets → **New client secret**. Copy the value (you can only see it once).
6. API permissions → **Microsoft Graph → Delegated permissions** → add:
   - `Mail.ReadWrite`
   - `Mail.Send`
   - `Calendars.ReadWrite`
   - `Contacts.Read`
   - `offline_access`
7. **Grant admin consent** (if you have admin rights and want it tenant-wide).

Set in `.env.local`:

```env
MICROSOFT_CLIENT_ID="<application-client-id>"
MICROSOFT_TENANT_ID="common"  # or your specific tenant id for single-tenant
MICROSOFT_CLIENT_SECRET="<client-secret-value>"
MICROSOFT_REDIRECT_URI="http://localhost:3000/api/auth/microsoft/callback"
```

## What gets synced

- **Email**: sent emails via the cadence engine bypass SMTP and go through Graph (`/me/sendMail`). Inbound replies are detected via subscription webhooks.
- **Calendar**: meeting events are read for the Agenda view.
- **Contacts**: synced into the SalesIQ `Contact` table on first connect.

## Webhooks

Microsoft Graph subscriptions need to be renewed regularly (max lifetime: 3 days for messages). SalesIQ renews automatically via the Inngest cron at 8 AM (`renewGraphSubscriptions` in `src/lib/cadence-send-utils.ts`).

For local development, the webhook subscription is skipped (Graph can't reach `localhost`). Use ngrok if you need to test inbound webhooks locally.

## Code references

- `src/lib/microsoft-graph.ts` — Graph client wrapper
- `src/app/api/auth/microsoft/route.ts` + `callback/route.ts` — OAuth flow
- `src/lib/contact-sync/microsoft-contacts.ts` — contact sync
- `src/app/api/webhooks/microsoft/route.ts` — webhook receiver

## Common issues

**Callback returns 401 with `AADSTS50011`**
The redirect URI in your `.env.local` does not exactly match the one registered in Entra. Trailing slashes matter.

**Calendar events not showing**
Check that the user granted `Calendars.ReadWrite` during consent. The Agenda view reads from `/me/events`.

## Related docs

- [Google Gmail integration](google.md)
- [Architecture overview](../../ARCHITECTURE.md)
