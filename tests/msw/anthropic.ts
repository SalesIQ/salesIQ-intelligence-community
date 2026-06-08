import { http, HttpResponse } from 'msw'

// Default canned response. Override per-test with mswServer.use(...).
export const anthropicHandlers = [
  http.post('https://api.anthropic.com/v1/messages', async () => {
    return HttpResponse.json({
      id: 'msg_test',
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-4-7',
      content: [
        {
          type: 'text',
          text: 'Default test response. Override mswServer.use(...) per test.',
        },
      ],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 10, output_tokens: 8 },
    })
  }),
]

// Helper: capture the request body for assertions.
export function anthropicJson(text: string, overrides: Record<string, unknown> = {}) {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-4-7',
    content: [{ type: 'text', text }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 8 },
    ...overrides,
  }
}
