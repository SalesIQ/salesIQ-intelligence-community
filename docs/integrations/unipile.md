# Unipile (LinkedIn + email outreach)

Unipile is the bridge between SalesIQ and LinkedIn (invitations, messages, profile data) plus optional email sending. It's required for cadence outreach to work.

## Setup

1. Sign up at <https://www.unipile.com>. Pricing starts around €39/month per connected LinkedIn account.
2. Find your **DSN** (something like `api30.unipile.com:16079`) in the dashboard.
3. Generate an **API key**.
4. Connect your LinkedIn (or Gmail/Outlook) account. Copy the **account_id**.

Set in `.env.local`:

```env
UNIPILE_DSN="api30.unipile.com:16079"
UNIPILE_API_KEY="YOUR_UNIPILE_API_KEY"
UNIPILE_ACCOUNT_ID="YOUR_UNIPILE_ACCOUNT_ID"
UNIPILE_WEBHOOK_SECRET="$(openssl rand -base64 32)"
```

## Webhook configuration

Unipile pushes events (incoming messages, accepted invites) to your app via webhooks. SalesIQ registers them automatically on first startup via `src/lib/unipile-webhooks.ts`.

The webhook endpoint is `POST /api/webhooks/unipile`. It verifies inbound traffic with `UNIPILE_WEBHOOK_SECRET` — **fail-closed**: if the env var is not set, the route returns 503 rather than silently accepting any request.

For local development, the webhook registration is skipped (Unipile can't reach `localhost`). To test webhooks locally, use ngrok or a similar tunnel:

```bash
ngrok http 3000
# Take the https URL and set:
APP_URL="https://abc123.ngrok.io" npm run dev
```

Restart the dev server with `APP_URL` set so the webhook URL Unipile sees points at the tunnel.

## Daily send caps

To stay under LinkedIn's rate limits, the cadence engine enforces:

- **15–20 invitations/day** (randomized at module load)
- **20–25 messages/day** (randomized)
- **100 emails/day**

Configurable in `src/lib/unipile.ts` via `getRandomDailyLimits()`. The values are intentionally randomized per server boot to avoid leaving a detection footprint.

## Sending mechanics

The cadence dispatcher runs every 15 minutes during a working window (Mon–Fri 8am–6pm). Per window:

- Per-channel cap: `ceil(daily / 40)` (so ~1 invite per window for cap of 40)
- 0–15 second initial jitter
- 10–45 second random delay between consecutive sends in the same batch

Files: `src/lib/cadence-send-utils.ts`, `src/lib/inngest/cadence-send-worker.ts`.

## Common issues

**Webhook returns 401 in production**
Check that `UNIPILE_WEBHOOK_SECRET` is identical in your env AND in the webhook config in Unipile's dashboard. The secret travels in the `Unipile-Auth` header.

**No messages going out**
Check `isWorkingWindow()` in `src/lib/cadence-send-utils.ts`. Sends only happen Mon–Fri 8am–6pm in the server's timezone. Override locally by editing the function or setting `NODE_ENV=development` and triggering manually.

**Daily cap hit unexpectedly**
The cap counts `sent` + `replied` + active `sending` rows. If a worker crashed mid-send, rows can be stuck in `sending` until `postSendCleanup` runs (every 15 min). Wait or call cleanup manually.

**`Already connected with X — skipped invite`**
Expected behavior. The dispatcher checks if you're already connected before sending an invitation, and marks the execution as sent with no Unipile call. This prevents spam.

## Related docs

- [Cadence dispatch flow](../../ARCHITECTURE.md#1-cadence-dispatch-the-most-critical-flow)
- [Webhook signature verification](../../SECURITY.md)
- [Customizing cadence templates](../customization/cadence-templates.md)
