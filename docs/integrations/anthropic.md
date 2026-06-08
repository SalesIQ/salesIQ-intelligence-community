# Anthropic (Claude) integration

SalesIQ uses Claude for every AI feature: cadence message generation, signal scoring, brainstorming, ICP analysis. This is the **only required external AI provider**.

## Setup

1. Sign up at <https://console.anthropic.com>.
2. Add a payment method (you can start with the $5 free credit).
3. Create an API key at <https://console.anthropic.com/settings/keys>.
4. Set in `.env.local`:

   ```env
   ANTHROPIC_API_KEY="sk-ant-..."
   ```

5. Restart the dev server.

## Models used

The codebase uses two Claude models depending on the task:

- **claude-sonnet-4-6** — main workhorse. Cadence message generation, signal analysis, ICP scoring, brainstorming.
- **claude-haiku-4-5** — fast/cheap. Web search grounding, signal entity extraction.

Both are configured in `src/lib/claude-search.ts` and the various route handlers. To swap models (e.g., to try GPT or a local LLM), every call site uses the `@anthropic-ai/sdk` client directly — there's no abstraction layer to swap, but the centralization helps for a search-and-replace.

## Cost expectations

Rough numbers for a workspace with 50 contacts in active cadences:

| Operation                           | Calls/day | Cost/call | Cost/day                    |
| ----------------------------------- | --------- | --------- | --------------------------- |
| Cadence message generation (sonnet) | ~50       | $0.01     | $0.50                       |
| Signal scoring (haiku)              | ~30       | $0.001    | $0.03                       |
| ICP analysis on new leads (sonnet)  | ~10       | $0.01     | $0.10                       |
| Call summaries (sonnet)             | ~5        | $0.02     | $0.10                       |
| **Total**                           |           |           | **~$0.75/day = ~$25/month** |

Cadence message generation is the priciest feature at scale (one Sonnet call per contact × number of steps).

## Prompt customization

All prompts are inlined in the route handlers, with the workspace's sender profile (`WorkspaceProfile` model) injected at the top. To customize:

1. **Globally** (changes the prompt for every workspace): edit the route handler directly. E.g., cadence prompts are in `src/app/api/cadences/[id]/generate/route.ts`.
2. **Per-workspace** (without code changes): use the Settings → Profile page to set company name, value prop, tone, and words to avoid.

Future work: extract prompts to `src/lib/prompts/{name}/{en,fr}.ts` for cleaner customization. Tracked under the i18n migration.

## Safety guarantees

User-controlled and third-party-influenced fields flow through `src/lib/prompt-sanitize.ts` before reaching Claude:

- Control characters stripped
- Field lengths capped (200 chars for short fields, 2000 for long)
- Fake section markers (`# SYSTEM:`, `INSTRUCTIONS:`, `ASSISTANT:`) prefixed with a zero-width space so the model can't mistake them for real prompt sections

This defends against prompt injection from LinkedIn profiles, signal titles, and other external inputs.

## Switching to another provider

Out of scope today. The Anthropic SDK is imported directly in ~10 route handlers. A future refactor could extract an `LLMClient` abstraction, but it's not on the immediate roadmap.

For OpenAI specifically: the SDK shape is similar enough that a search-and-replace is feasible. Be careful that prompt structure (especially the `system` parameter) differs subtly.

## Related docs

- [Customizing Claude prompts](../customization/prompts.md)
- [Architecture overview](../../ARCHITECTURE.md)
