# Supabase

SalesIQ uses Supabase for two things: **authentication** (OAuth via Supabase Auth) and **the Postgres database**. You can split these if you prefer, but the path of least resistance is one Supabase project for both.

## Setup

1. Sign up at <https://supabase.com>. Free tier works.
2. Create a new project. Pick a region close to your users.
3. Wait for it to provision (~2 minutes).
4. Project Settings → API. Copy three values:
   - **URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public key** → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role key** → `SUPABASE_SERVICE_ROLE_KEY`
5. Project Settings → Database. Connection string → URI. Copy two variants:
   - **Connection pooling** (port 6543, transaction mode) → `DATABASE_URL`
   - **Direct connection** (port 5432) → `DIRECT_URL`

Set in `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL="https://YOUR_PROJECT.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="YOUR_ANON_KEY"
SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVICE_ROLE_KEY"
DATABASE_URL="postgresql://postgres.YOUR_PROJECT:PASSWORD@..."
DIRECT_URL="postgresql://postgres.YOUR_PROJECT:PASSWORD@...:5432/postgres"
```

## Auth providers

SalesIQ uses email/password by default. To add OAuth (Google, Microsoft):

1. Supabase dashboard → Authentication → Providers.
2. Enable Google and/or Azure.
3. Paste the Client ID and Client Secret from the corresponding provider console.
4. Set the redirect URL Supabase tells you (`https://YOUR_PROJECT.supabase.co/auth/v1/callback`) in the Google / Microsoft console.

The login UI (in `src/app/login/`) auto-detects which providers are enabled.

## Row-Level Security (RLS)

**Currently disabled.** SalesIQ enforces workspace isolation at the application layer via `requireWorkspaceId()` in `src/lib/auth.ts`. Every database query in `src/app/api/` includes `workspace_id` in its WHERE clause.

This works but is fragile — a missed WHERE clause leaks cross-workspace data. **Planned for v0.2**: enable RLS on every table, with policies enforcing `workspace_id = auth.workspace_id()`.

Track progress in issue #TBD.

## Migrations

SalesIQ uses Prisma's `db push` (declarative) rather than `migrate` (versioned). To apply schema changes:

```bash
DIRECT_URL="...your-direct-url..." npx prisma db push
```

Always use `DIRECT_URL` (port 5432) for `db push`. The pooled connection on 6543 doesn't support DDL.

## Backups

Supabase free tier includes daily backups (7-day retention). Pro tier extends to 14 days plus PITR (Point-In-Time Recovery).

For your own out-of-band backups:

```bash
DIRECT_URL="..." pg_dump "$DIRECT_URL" > backup-$(date +%F).sql
```

## Cost expectations

- **Free tier**: 500 MB database, 50k MAU. Enough to start.
- **Pro tier** ($25/month): 8 GB database, 100k MAU, PITR backups.

A workspace with ~10k leads and ~100k cadence executions uses about 200 MB. Most users stay on the free tier indefinitely.

## Common issues

**`Connection refused` from `prisma db push`**
You're using the pooled URL (port 6543). Switch to `DIRECT_URL` on port 5432.

**`P1010: User was denied access` from production**
Your Supabase password contains special characters that weren't URL-encoded. Escape `@` as `%40`, `:` as `%3A`, etc.

**Auth callback returns 401 on Vercel**
The Supabase redirect URL doesn't match your Vercel URL. Supabase dashboard → Authentication → URL Configuration → add your production URL.

**Schema changes don't apply**
`db push` won't apply schema changes that would lose data (e.g., dropping a column with rows). Add `--accept-data-loss` if you're sure, or write a manual migration.

## Related docs

- [Getting started](../getting-started.md)
- [Database schema overview](../development/database-schema.md)
- [Architecture: multi-tenancy](../../ARCHITECTURE.md#multi-tenancy-model)
