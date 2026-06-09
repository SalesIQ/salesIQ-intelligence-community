import { config as loadEnv } from 'dotenv'
import { defineConfig } from 'prisma/config'

// Load env files in Next.js precedence order so `prisma db push` works
// out of the box for fresh clones that put their values in .env.local.
// Existing process.env values (e.g. injected by `op run` or Vercel) win.
loadEnv({ path: '.env.local' })
loadEnv({ path: '.env' })

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Schema operations (`prisma db push`, `prisma migrate`) require a direct
    // unpooled connection — Supabase's transaction pooler on :6543 rejects DDL.
    // Runtime queries go through `src/lib/prisma.ts` with `@prisma/adapter-pg`
    // using `DATABASE_URL` (pooled), so this override only affects the CLI.
    url: process.env['DIRECT_URL'] ?? process.env['DATABASE_URL']!,
  },
})
