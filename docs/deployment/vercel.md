# Deploying to Vercel

The fastest path to production. SalesIQ is built for Vercel from day one.

## Prerequisites

- A Vercel account
- A Supabase project for the database
- An Anthropic API key
- All required env vars from `.env.example`

## Step 1: Push to GitHub

Vercel deploys from a GitHub repo. If you've forked the SalesIQ repo, you're done — go to step 2.

If you cloned and you want to push to your own private repo:

```bash
git remote remove origin
git remote add origin git@github.com:YOU/your-repo.git
git push -u origin dev
```

## Step 2: Import the project on Vercel

1. Vercel dashboard → **Add New** → **Project**.
2. Select your GitHub repo.
3. Framework preset: **Next.js** (auto-detected).
4. Root directory: leave blank.
5. Build command: `npm run build` (default).
6. Output directory: leave blank.

## Step 3: Set environment variables

In the **Environment Variables** section, copy every var from `.env.example` and paste the real values.

Critical ones:

- `DATABASE_URL` — your Supabase **pooled** connection string (port 6543, transaction mode)
- `DIRECT_URL` — your Supabase **direct** connection string (port 5432, for migrations)
- `ENCRYPTION_SECRET` — generate fresh: `openssl rand -hex 32`
- `CRON_SECRET`, `ADMIN_API_KEY`, `SIGNAL_CRON_SECRET` — generate fresh each
- `ANTHROPIC_API_KEY`
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`

For OAuth redirects (Microsoft, Google, Unipile callbacks), set them to your Vercel URL:

```env
NEXT_PUBLIC_APP_URL="https://your-app.vercel.app"
MICROSOFT_REDIRECT_URI="https://your-app.vercel.app/api/auth/microsoft/callback"
GOOGLE_REDIRECT_URI="https://your-app.vercel.app/api/auth/google/callback"
```

Don't forget to add these redirect URIs in the Microsoft Entra and Google Cloud consoles too.

## Step 4: Deploy

Click **Deploy**. The first build takes 3-5 minutes (Prisma generate + Next build).

The `postinstall` hook runs `prisma generate` automatically, but **the schema is not pushed**. After the first deploy, run the schema once locally pointing at production:

```bash
DIRECT_URL="postgresql://...your-supabase-direct..." npx prisma db push
```

For future schema changes, repeat this command.

## Step 5: Configure cron jobs

Vercel reads `vercel.json` for cron configuration. The bundled config schedules:

- `/api/signals/cron-run` every 30 minutes
- `/api/tenders/cron-run` daily at 3 AM UTC
- `/api/cadences/cron-send` every 15 minutes (fallback; the primary scheduler is Inngest)

These crons run as POST requests with a `Bearer ${CRON_SECRET}` header. The header is set automatically by Vercel using the env var.

## Step 6: Configure Inngest

The cadence engine runs on Inngest, not Vercel cron. Two options:

### Option A: Inngest Cloud (recommended)

1. Sign up at <https://www.inngest.com>.
2. Create an app called `salesiq`.
3. Copy the **Event Key** and **Signing Key** into Vercel env vars: `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY`.
4. Redeploy. Inngest will auto-discover your `/api/inngest` endpoint.

### Option B: Self-host Inngest

Run the Inngest server alongside your app. See <https://www.inngest.com/docs/self-hosting>. Point `NEXT_PUBLIC_APP_URL` at the self-hosted instance.

## Step 7: Verify

1. Open your Vercel deployment URL.
2. Sign up as the first user.
3. Settings → Integrations → connect Unipile / Anthropic / etc.
4. Run a discovery search to verify Claude integration works.

## Common issues

**`Connection refused` on first request**
You forgot to run `npx prisma db push` against production. The schema isn't in the database.

**Cron jobs not firing**
Vercel cron requires a paid plan (Pro+). On Hobby plans, fall back to a third-party cron service hitting `/api/cadences/cron-send` with the bearer secret.

**OAuth callbacks fail with 401**
The redirect URI registered in Google / Microsoft / Unipile must exactly match the env var. Trailing slashes matter.

**Inngest jobs don't appear in the dashboard**
The signing key was wrong, or the Vercel deployment hasn't completed yet. Inngest auto-syncs on first request to `/api/inngest`.

## Cost expectations

For a single workspace with light usage:

- **Vercel Hobby**: $0/month (works, but no Vercel cron)
- **Vercel Pro**: $20/month per user
- **Supabase free tier**: $0/month (500MB DB, enough to start)
- **Anthropic**: ~$0.50 per 100 generated cadence messages (Claude Sonnet)
- **Inngest free tier**: $0/month (50k events/month)
- **Unipile**: ~€39/month per LinkedIn account

So a solo user with one LinkedIn account: roughly **€40-60/month** for everything.

## Related docs

- [Self-hosting with Docker](docker.md)
- [Self-hosting on a VPS](self-hosted.md)
- [Anthropic integration](../integrations/anthropic.md)
- [Unipile integration](../integrations/unipile.md)
