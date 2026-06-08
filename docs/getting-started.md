# Getting started

This guide gets a fresh clone of SalesIQ running locally in about 10 minutes.

## Prerequisites

- **Node.js 20+** (`node -v`)
- **Docker** with Docker Compose (`docker compose version`)
- **A Supabase project** — free tier is fine. Sign up at <https://supabase.com>.
- **An Anthropic API key** — free credits available. Get one at <https://console.anthropic.com>.

Everything else (Unipile, Pipedrive, enrichment APIs) is optional. Features that need them degrade gracefully.

## Step 1: Clone and install

```bash
git clone https://github.com/SalesIQ/salesIQ-intelligence-community.git
cd salesIQ-intelligence-community
npm install
```

## Step 2: Configure your environment

```bash
cp .env.example .env.local
```

Open `.env.local` and fill in the **required** keys:

```env
# Database — leave the defaults if you're using the bundled docker-compose
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/salesiq"
DIRECT_URL="postgresql://postgres:postgres@localhost:5432/salesiq"

# App secrets — generate with openssl
ENCRYPTION_SECRET="$(openssl rand -hex 32)"   # 64-char hex
CRON_SECRET="$(openssl rand -base64 32)"
ADMIN_API_KEY="$(openssl rand -base64 32)"
SIGNAL_CRON_SECRET="$(openssl rand -base64 32)"

# Supabase — Project Settings -> API
NEXT_PUBLIC_SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="YOUR_ANON_KEY"
SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVICE_ROLE_KEY"

# Anthropic
ANTHROPIC_API_KEY="sk-ant-..."
```

The other sections (Unipile, Microsoft, Google, Lusha, Dropcontact) are optional. The README has the full list with explanations.

## Step 3: Start the database

```bash
docker compose up -d
```

If your environment has the older standalone binary instead of the v2 plugin, use `docker-compose` (with a hyphen) — the rest of the guide works identically.

This brings up Postgres 16 on `localhost:5432` and an Inngest dev server on `localhost:8288`.

Check that Postgres is healthy:

```bash
docker compose ps
# postgres should be "Up" and "healthy"
```

## Step 4: Apply the schema

```bash
npx prisma db push
```

You should see `🚀 Your database is now in sync with your Prisma schema`.

## Step 5: Start the dev server

```bash
npm run dev
```

Open <http://localhost:3000>. You'll see the login screen.

## Step 6: Create your first account

Click **Sign up**. The first user automatically becomes the owner of a new workspace.

## What's next?

- **Connect integrations** in Settings → Integrations:
  - Anthropic (already done via env var)
  - Unipile to enable LinkedIn + email outreach
  - Pipedrive to sync deals
- **Configure the AI sender profile** in Settings → Profile: company name, value prop, tone, words to avoid. This drives every Claude-generated message.
- **Run the test suite** to verify everything works:
  ```bash
  npm test
  ```

## Troubleshooting

**`ENCRYPTION_SECRET environment variable is required`**
You forgot to set `ENCRYPTION_SECRET` in `.env.local`. Generate one with `openssl rand -hex 32`.

**`Connection refused` on `prisma db push`**
Postgres isn't running. Run `docker compose up -d` first and wait 5 seconds.

**`The "private": true` warning from npm**
Expected. The repo is private until the open-source launch. Self-hosting still works; `private: true` only stops npm publishing.

**The dev server starts but every page is blank**
Open the browser console. Most likely the Supabase keys are wrong. Double-check them against Supabase Project Settings → API.

**The cadence engine doesn't send anything**
That's correct — cadences only run during working windows (Mon–Fri, 8am–6pm in the server's timezone). Set `NODE_ENV=development` and use the `/api/cadences/cron-send` endpoint with a `Bearer ${CRON_SECRET}` header to trigger a manual run.

## Using ngrok to receive webhooks on localhost

In localhost, Gmail Pub/Sub, Microsoft Graph, Unipile, and Inngest Cloud cannot push events to `http://localhost:3000` — they can only reach a public URL. The platform falls back to the manual `⇣ Synchroniser` button for emails and a `curl` trigger for cadences (see Troubleshooting above), but you may want full real-time behavior while developing.

[ngrok](https://ngrok.com) tunnels your local port through a public HTTPS URL.

```bash
# 1. Install ngrok (one-off)
brew install ngrok           # or download from ngrok.com
ngrok config add-authtoken <YOUR_TOKEN>   # free token from ngrok dashboard

# 2. Start a tunnel to your dev server
ngrok http 3000
# → forwards https://abc123.ngrok-free.app  →  http://localhost:3000
```

While the tunnel is up:

1. Edit `.env.local`:
   ```env
   NEXT_PUBLIC_APP_URL="https://abc123.ngrok-free.app"
   GOOGLE_REDIRECT_URI="https://abc123.ngrok-free.app/api/auth/google/callback"
   MICROSOFT_REDIRECT_URI="https://abc123.ngrok-free.app/api/auth/microsoft/callback"
   ```
2. Add the new redirect URIs to your **Google Cloud Console** and **Microsoft Entra app** OAuth client allow-lists (otherwise the callback returns `redirect_uri_mismatch`).
3. Restart the dev server (`./scripts/dev.sh`).
4. Reconnect Gmail / Outlook / Unipile from Settings → Connections. Their webhook subscriptions will register against the ngrok URL.
5. **Inngest Cloud**: in the Inngest dashboard, point the app's serving URL at `https://abc123.ngrok-free.app/api/inngest` so the cron functions can fire.

Caveats:

- The free ngrok tier gives you a new random URL every restart, which means re-registering everything. Pin a static domain (paid tier ~$8/mo) or run a homelab tunnel if you tunnel often.
- This is purely for development. For real outreach use, deploy to Vercel or a VPS — it's free and stable.

## Related docs

- [Architecture overview](../ARCHITECTURE.md)
- [Deployment to Vercel](deployment/vercel.md)
- [Self-hosting with Docker](deployment/docker.md)
- [Contributing](../CONTRIBUTING.md)
