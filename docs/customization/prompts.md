# Customizing Claude prompts

Every AI-generated text in SalesIQ comes from a Claude prompt. This guide explains where to find them and how to customize without forking.

## Where prompts live

Prompts are inlined in the route handlers and Inngest workers. The main ones:

| File                                          | What it generates                                                               |
| --------------------------------------------- | ------------------------------------------------------------------------------- |
| `src/app/api/cadences/[id]/generate/route.ts` | Cadence outreach messages (LinkedIn invitations excluded — sent without a note) |
| `src/lib/claude-search.ts`                    | Discovery searches with web grounding                                           |
| `src/lib/signals/entity-extractor.ts`         | Signal entity extraction (company, person, event type)                          |
| `src/lib/signals/scoring.ts`                  | Composite signal score from raw inputs                                          |
| `src/app/api/calls/summarize/route.ts`        | Post-call summary + next-step suggestions                                       |
| `src/lib/learning.ts`                         | ICP-similarity scoring against won deals                                        |

There's no central `prompts/` directory yet — extracting them is on the roadmap (tracked under the i18n migration since prompt-per-locale is part of that work).

## Customize without code changes

The most common customizations don't need code edits:

### 1. Sender profile (Settings → Profile)

Every cadence prompt receives the workspace's `WorkspaceProfile`:

- **Company name** — who the sender represents
- **Description** — what the company does
- **Value proposition** — the elevator pitch
- **Tone** — formal, casual, technical, witty, etc.
- **Words to avoid** — buzzwords or phrases that don't match your brand

Set these once and every generated message picks them up automatically.

### 2. Custom guidelines (per cadence)

When creating a cadence, set `mode = "custom"` and add `guidelines`. These are appended to the system prompt:

> INSTRUCTIONS SPÉCIFIQUES :
> {your guidelines here}

Use for one-off campaign tweaks ("emphasize ROI", "reference the recent funding round", "skip the social-proof paragraph").

Inputs are sanitized through `src/lib/prompt-sanitize.ts` — control characters stripped, length capped at 2000 chars, fake section markers neutralized — so you don't have to worry about injecting malformed content.

## Customize with code changes

For deeper customization (changing the system prompt structure, swapping models, adding new prompt-driven features), edit the route handler directly.

Example — change the tone enforcement in `src/app/api/cadences/[id]/generate/route.ts`:

```ts
system: `You are an expert in B2B outbound prospecting...

${senderContext}

Rules:
- Use a maximum of one sentence per paragraph    // ← new rule
- ...
${guidelinesBlock}`
```

Then commit, push, redeploy.

## Model selection

Each call site specifies the Claude model:

```ts
const response = await client.messages.create({
  model: 'claude-sonnet-4-6',
  max_tokens: 1500,
  // ...
})
```

To use a cheaper model (Haiku) for less-critical features:

- Discovery search → already Sonnet
- Signal scoring → already Haiku
- Cadence generation → Sonnet (recommended; Haiku produces noticeably worse personalization)

To use a more powerful model (Opus):

```ts
model: 'claude-opus-4-7',
```

Opus is ~5× the cost of Sonnet and slower. Reserve it for flows where personalization quality justifies the cost.

## Adding a new AI feature

1. Add a new route handler under `src/app/api/your-feature/route.ts` or an Inngest worker under `src/lib/inngest/`.
2. Import `Anthropic` from `@anthropic-ai/sdk`.
3. Sanitize any user-controlled inputs via `src/lib/prompt-sanitize.ts`.
4. Call `client.messages.create({ ... })`.
5. Parse the response (most prompts return JSON inside `\`\`\`json`fences — the`extract-json`helper pattern in`src/app/api/cadences/[id]/generate/route.ts` is a good template).
6. Write a unit test that mocks the Anthropic response via `mswServer.use(...)` — see `tests/msw/anthropic.ts`.

## Best practices

- **Always sanitize user inputs** before injection into prompts. Use the helpers in `src/lib/prompt-sanitize.ts`.
- **Set `max_tokens` conservatively**. Anthropic charges for output tokens — leaving `max_tokens` unbounded is a cost footgun.
- **Use JSON output mode** (`<request_for_json_object>...</request_for_json_object>` in the prompt) rather than free-text parsing.
- **Add a retry layer** for 529 (overloaded) and 429 (rate limit) errors. The pattern in `src/app/api/cadences/[id]/generate/route.ts` (`callWithRetry`) is the reference.
- **Always test with mocked Anthropic** in CI. See `tests/msw/anthropic.ts` for the MSW handler pattern.

## Related docs

- [Anthropic integration](../integrations/anthropic.md)
- [Cadence templates](cadence-templates.md)
- [Prompt-injection defenses](../../SECURITY.md)
