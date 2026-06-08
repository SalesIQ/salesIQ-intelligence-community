# Enrichment providers (Lusha, Dropcontact, Serper, AssemblyAI)

All four are optional. SalesIQ uses them to fill in missing contact data, find emails, run web searches, and transcribe calls. If a provider isn't configured, the corresponding feature degrades gracefully (the lead just stays un-enriched).

## Lusha (premium B2B enrichment)

- Sign up at <https://www.lusha.com>. Pricing: ~$0.30/contact.
- Settings → API → generate key.
- `.env.local`: `LUSHA_API_KEY="..."`

What it does: given a LinkedIn URL or email, returns direct phone, work email, job title, seniority, company size.

Code: `src/lib/lusha.ts`.

## Dropcontact (primary email finder)

- Sign up at <https://www.dropcontact.com>. Pricing: per-lookup, billed monthly.
- Account → API → copy key.
- `.env.local`: `DROPCONTACT_API_KEY="..."`

What it does: given a person name + company domain, returns the most likely work email (with confidence score). Asynchronous API: SalesIQ polls for results.

Code: `src/lib/dropcontact.ts`.

## Serper (Google Search API)

- Sign up at <https://serper.dev>. Free tier: 2500 queries/month.
- Dashboard → API key.
- `.env.local`: `SERPER_API_KEY="..."`

What it does: Google search results used by the **Deep Search** feature. The agent fires up to ~10 queries per search session.

Code: `src/lib/serper.ts`. Used by lead enrichment, web-grounded Claude searches, and Google Maps places search.

## AssemblyAI (call transcription)

- Sign up at <https://www.assemblyai.com>. Free tier: 5 hours/month.
- Account → API key.
- `.env.local`: `ASSEMBLYAI_API_KEY="..."`

What it does: transcribes live call audio for the **Calls** feature. Streaming API for in-call coaching + final transcript for post-call summary.

Code: `src/app/api/calls/transcribe-stream/route.ts`.

## Cost expectations

For a workspace with 100 enrichments/month + 10 calls (Calls feature is currently hidden — see CHANGELOG):

| Provider                       | Monthly cost   |
| ------------------------------ | -------------- |
| Lusha (premium contacts only)  | ~$30           |
| Dropcontact (email finder)     | ~$25           |
| Serper (~200 queries)          | $0 (free tier) |
| AssemblyAI (~5 hours of calls) | $0 (free tier) |

Skipping Lusha and Dropcontact is fine — the platform falls back to LinkedIn-only enrichment and email pattern guessing (`src/lib/email-pattern.ts`).

## Related docs

- [Anthropic integration](anthropic.md) — for the AI side
- [Customizing prompts](../customization/prompts.md)
