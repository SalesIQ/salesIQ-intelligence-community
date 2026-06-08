import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
import unusedImports from 'eslint-plugin-unused-imports'

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'coverage/**',
    'src/generated/**',
  ]),
  // Project-specific rule tuning. The Phase 1 audit identified two
  // recurring patterns we accept for now:
  //
  // 1. `any` for external API response shapes (Unipile, Lusha, Anthropic SDK,
  //    Serper, etc.). Properly typing them requires hand-writing types that
  //    will drift from the upstream APIs. Tracked for a future cleanup pass
  //    (see CHANGELOG roadmap). Downgraded to warning so CI isn't blocked.
  //
  // 2. Unescaped entities in JSX text (apostrophes in French copy mostly).
  //    Cosmetic; users never see the warning. Downgraded to warning.
  //
  // Both rules stay visible in editor output so contributors are aware. The
  // intent is to ratchet these back to errors module-by-module as the code
  // is touched.
  {
    plugins: {
      'unused-imports': unusedImports,
    },
    rules: {
      // Auto-fix unused imports; the standard rule has no auto-fix.
      '@typescript-eslint/no-unused-vars': 'off',
      'unused-imports/no-unused-imports': 'warn',
      'unused-imports/no-unused-vars': [
        'warn',
        {
          vars: 'all',
          varsIgnorePattern: '^_',
          args: 'after-used',
          argsIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',
      'react/no-unescaped-entities': 'warn',
      // React 19 lint rules — these flag genuine anti-patterns
      // (setState in effects, function accessed before declared) but the
      // existing offending components were written before the rules existed.
      // Tracking a cleanup pass; downgraded to warn so CI isn't blocked
      // and new code is still flagged in editors.
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/purity': 'warn',
    },
  },
])

export default eslintConfig
