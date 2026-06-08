# Contributing translations

SalesIQ ships in English and French. We use [next-intl](https://next-intl-docs.vercel.app/) under the hood.

## Project structure

```
messages/
  en.json          # English translations (primary)
  fr.json          # French translations
src/i18n/
  config.ts        # LOCALES list, default, cookie name
  request.ts       # server-side locale resolution
```

The translation files are flat JSON namespaced by feature:

```json
{
  "common": { "save": "Save" },
  "errors": { "notFound": "Page not found" },
  "auth": { "login": "Log in" }
}
```

## Adding a new translation key

1. Add the key to `messages/en.json` first (English is the source of truth).
2. Add the same key with the translated value to `messages/fr.json`.
3. Use it in code:

   ```tsx
   // Server component
   import { getTranslations } from 'next-intl/server'
   const t = await getTranslations('errors')
   return <p>{t('notFound')}</p>
   ```

   ```tsx
   // Client component
   'use client'
   import { useTranslations } from 'next-intl'
   const t = useTranslations('errors')
   return <p>{t('notFound')}</p>
   ```

## Adding a new locale

1. Add the locale code to `LOCALES` in `src/i18n/config.ts`:

   ```ts
   export const LOCALES = ['en', 'fr', 'de'] as const
   ```

2. Create `messages/de.json` with every key from `messages/en.json`, translated.
3. Add a check on the `messages/en.json` ↔ `messages/de.json` key parity to CI (TODO).
4. Update the language switcher UI to expose the new locale.

## Migrating hardcoded strings

The platform was originally French-only. There's a significant amount of hardcoded French in `src/app/`, `src/components/`, and `src/hooks/`. The migration is opportunistic:

- When you touch a file for any other reason, migrate its strings to translation keys.
- Add the keys to `en.json` and `fr.json`.
- Open a PR with `[i18n]` in the title so the maintainers can track progress.

A good rule of thumb: if a string is shown to the user, it should be a translation key. Toast notifications, error messages, button labels, form placeholders, page titles — all of these. The exceptions are content where bilingual mixing is intentional (e.g., generated outreach messages, which adapt to `Workspace.locale`).

## Switching locale at runtime

The locale is resolved server-side in this order:

1. Cookie `salesiq_locale` if set to a supported code
2. The user's `Accept-Language` header, first supported match
3. The default locale (`en`)

Users change locale by POSTing to `/api/locale`:

```ts
await fetch('/api/locale', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ locale: 'fr' }),
})
location.reload()
```

A language switcher component is on the roadmap. Until then, this is the manual path.

## Claude prompt localization

Currently the Claude prompts (cadence message generation, signal scoring) are hardcoded in French. This is being addressed in a separate effort:

1. A `Workspace.locale` column will be added to the schema.
2. Prompts will be moved to `src/lib/prompts/{name}/{en,fr}.ts`.
3. The route handlers will pick the variant matching the workspace's locale.

Until then, the platform generates French outreach by default. Set `Workspace.locale = 'en'` (manually in DB for now) to test the migration path.

## Style guidelines

- **Be consistent across languages.** If English says "Log in" use sentence case in French too ("Connexion", not "CONNEXION").
- **Match the tone of the surrounding context.** Casual where the rest is casual, formal where the rest is formal.
- **Avoid English in French translations** unless the term is genuinely a loanword in business French (e.g., "Dashboard", "Pipeline" stay as-is in fr.json — they're not translated).
- **Pluralization**: next-intl supports ICU format. Use it for counts:

  ```json
  { "leads": "{count, plural, one {# lead} other {# leads}}" }
  ```

## Testing translations locally

```bash
# Force English
curl -X POST http://localhost:3000/api/locale \
  -H 'Content-Type: application/json' \
  -d '{"locale":"en"}' -b cookies.txt -c cookies.txt
curl http://localhost:3000 -b cookies.txt

# Force French
curl -X POST http://localhost:3000/api/locale \
  -H 'Content-Type: application/json' \
  -d '{"locale":"fr"}' -b cookies.txt -c cookies.txt
```

Or simply open the dev server in a browser and set the cookie via DevTools → Application → Cookies → `salesiq_locale`.
