/**
 * Inputs passed to the cadence prompt template, after sanitization.
 * Both locales receive identical fields; only the prose differs.
 */
export interface CadencePromptInputs {
  senderContext: string
  guidelinesBlock: string
  stepsDesc: string
  contactContext: string
  companyName: string
}

/**
 * Sanitized workspace profile values. Used to build `senderContext`
 * with locale-specific labels.
 */
export interface SenderProfile {
  companyName: string
  description: string
  valueProp: string
  tone: string
  avoidWords: string
}

/**
 * Sanitized per-contact + per-lead context. Used to build `contactContext`
 * with locale-specific labels.
 */
export interface ContactContext {
  contactName: string
  contactTitle: string
  companyName: string
  industry: string
  country: string
  aiSummary: string
  aiReason: string
  signals: string
}

export interface CadencePrompts {
  buildSenderContext: (profile: SenderProfile) => string
  buildContactContext: (ctx: ContactContext) => string
  buildGuidelinesBlock: (guidelines: string) => string
  buildSystemPrompt: (senderContext: string, guidelinesBlock: string) => string
  buildUserMessage: (contactContext: string, stepsDesc: string, companyName: string) => string
}
