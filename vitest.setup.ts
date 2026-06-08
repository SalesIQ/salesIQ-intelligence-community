import { afterAll, afterEach, beforeAll } from 'vitest'
import { faker } from '@faker-js/faker'
import { config as loadEnv } from 'dotenv'
import { resolve } from 'node:path'
import { mswServer } from './tests/helpers/msw-server'

// Load test env explicitly before anything else imports app code.
// override:false so CI-injected env vars (DATABASE_URL etc.) take precedence
// over the local defaults in .env.test. Locally .env.test still fills in
// every var since the shell doesn't pre-populate them.
loadEnv({ path: resolve(__dirname, '.env.test'), override: false })

// Deterministic random data — keep tests reproducible.
faker.seed(1)

beforeAll(() => {
  mswServer.listen({
    onUnhandledRequest: (req, print) => {
      // Allow local connections (DB, file system) — only HTTP(S) external calls
      // should be intercepted. MSW already scopes to fetch/axios.
      const url = req.url
      if (url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1')) {
        return
      }
      print.warning()
      throw new Error(
        `Unhandled external HTTP call to ${url}. Add a handler in tests/msw/ or use server.use() in the test.`,
      )
    },
  })
})

afterEach(() => {
  mswServer.resetHandlers()
})

afterAll(() => {
  mswServer.close()
})
