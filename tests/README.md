# Tests

## Quick start

```bash
# 1. Start a local Postgres for tests (one-off)
docker run -d --name salesiq-test-pg \
  -p 54329:5432 \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=salesiq_test \
  postgres:16

# 2. Apply the Prisma schema to the test DB
DATABASE_URL="postgresql://postgres:postgres@localhost:54329/salesiq_test" \
DIRECT_URL="postgresql://postgres:postgres@localhost:54329/salesiq_test" \
  npx prisma migrate deploy

# 3. Run the suite
npm test                 # one-shot
npm run test:watch       # watch mode
npm run test:coverage    # with HTML coverage report → coverage/index.html
npm run test:ui          # Vitest UI in browser
```

Test env is loaded from `.env.test` automatically by `vitest.setup.ts`.

## Structure

```
tests/
  helpers/            shared test infrastructure
    db.ts             Prisma client + truncate helpers
    factories.ts      entity factories (workspace, user, cadence, …)
    msw-server.ts     MSW server with all external API handlers registered
    fixtures/         static JSON/CSV samples (webhooks, imports)
  msw/                per-provider request handlers (Anthropic, Unipile, …)
  unit/               pure-function tests, no DB required
  integration/        DB-backed tests (need running Postgres)
```

## Writing tests

### Unit (no DB)

```ts
import { describe, it, expect } from 'vitest'
import { sanitizePromptInput } from '@/lib/prompt-sanitize'

describe('sanitizePromptInput', () => {
  it('escapes curly braces', () => {
    expect(sanitizePromptInput('{{evil}}')).toBe('\\{\\{evil\\}\\}')
  })
})
```

### Integration (DB + factories)

```ts
import { describe, it, expect, beforeEach } from 'vitest'
import { factories } from '../helpers/factories'
import { truncate } from '../helpers/db'

describe('cadence dispatcher', () => {
  beforeEach(() => truncate(['cadence_executions', 'cadences', 'contacts', 'leads', 'workspaces']))

  it('schedules executions for due contacts', async () => {
    const ws = await factories.workspace()
    // …
  })
})
```

### Overriding an MSW handler per test

```ts
import { mswServer } from '../helpers/msw-server'
import { http, HttpResponse } from 'msw'

it('handles Anthropic 529 with retry', async () => {
  let attempts = 0
  mswServer.use(
    http.post('https://api.anthropic.com/v1/messages', () => {
      attempts++
      if (attempts < 3) return new HttpResponse(null, { status: 529 })
      return HttpResponse.json({
        /* ... */
      })
    }),
  )
  // …
})
```

## CI

`.github/workflows/test.yml` runs the full suite on every push and PR against a
postgres:16 service. Coverage is uploaded as an artifact.
