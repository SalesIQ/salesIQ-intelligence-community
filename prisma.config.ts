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
    url: process.env['DATABASE_URL']!,
  },
})
