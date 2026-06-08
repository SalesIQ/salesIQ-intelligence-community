import { defineConfig } from 'vitest/config'
import { resolve } from 'node:path'

export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    setupFiles: ['./vitest.setup.ts'],
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**', 'dist/**', '.next/**'],
    testTimeout: 15_000,
    hookTimeout: 30_000,
    // Single-fork: integration tests share a Postgres database, so parallel
    // workers would step on each other through TRUNCATE. The suite is small
    // enough that sequential execution is fine. If unit-only runs are needed,
    // pass --pool=threads on the CLI.
    pool: 'forks',
    poolOptions: {
      forks: {
        singleFork: true,
      },
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: ['src/lib/**', 'src/app/api/**/route.ts'],
      exclude: [
        'src/lib/**/*.d.ts',
        'src/lib/prisma.ts',
        'src/lib/supabase-client.ts',
        'src/lib/supabase-server.ts',
        'src/lib/supabase.ts',
      ],
      // Coverage thresholds are intentionally NOT enforced in CI right now.
      // Phase 1 covered the critical-risk modules (encryption, prompt-sanitize,
      // unipile-webhook-auth, auto-create-deal, cadence-send-utils,
      // import-contacts-utils, deep-search/budget). Phase 3 of the test plan
      // will tighten coverage to:
      //   global lines/statements 65, branches 70, functions 70
      //   cadence-send-utils 90 / 85, encryption 90 / 85
      //   unipile-webhooks 85, inngest/** 85, signals/** 80, deep-search/** 80
      // Re-enable the `thresholds` block once those targets are within reach.
    },
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
})
