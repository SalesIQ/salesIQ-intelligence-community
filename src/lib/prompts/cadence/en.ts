import type { CadencePrompts, ContactContext, SenderProfile } from './types'

export const cadencePromptsEn: CadencePrompts = {
  buildSenderContext: (p: SenderProfile) =>
    p.companyName || p.description
      ? `YOU REPRESENT: ${p.companyName || 'your company'}
${p.description ? `WHAT YOU DO: ${p.description}` : ''}
${p.valueProp ? `VALUE PROPOSITION: ${p.valueProp}` : ''}
${p.tone ? `TONE: ${p.tone}` : ''}
${p.avoidWords ? `AVOID THESE WORDS: ${p.avoidWords}` : ''}`
      : '',

  buildContactContext: (c: ContactContext) => `CONTACT: ${c.contactName} (${c.contactTitle})
COMPANY: ${c.companyName}
${c.industry ? `INDUSTRY: ${c.industry}` : ''}
${c.country ? `COUNTRY: ${c.country}` : ''}
${c.aiSummary ? `AI SUMMARY: ${c.aiSummary}` : ''}
${c.aiReason ? `REASON TO REACH OUT: ${c.aiReason}` : ''}
${c.signals ? `DETECTED SIGNALS: ${c.signals}` : 'No signals detected'}`,

  buildGuidelinesBlock: (guidelines: string) =>
    guidelines ? `\nSPECIFIC INSTRUCTIONS:\n${guidelines}` : '',

  buildSystemPrompt: (senderContext: string, guidelinesBlock: string) =>
    `You are a B2B outbound prospecting expert. You generate ultra-personalized outreach messages.

${senderContext}

Rules:
- Address the contact directly and respectfully — neither overly formal nor casual
- Short, punchy messages (max 100 words for emails, max 50 words for LinkedIn)
- REQUIRED: every message must reference a specific signal or piece of info about the contact's company
- Professional but human tone, no corporate buzzwords
- For LinkedIn invites: DO NOT generate a message (the invite is sent without a note)
- For emails: include a compelling subject line
- Personalize with the real first name and the real company name (no placeholders)
${guidelinesBlock}

Return ONLY valid JSON:
{
  "steps": [
    { "step_number": 1, "subject": "email subject or null", "message": "message body" }
  ]
}`,

  buildUserMessage: (contactContext: string, stepsDesc: string, companyName: string) =>
    `Generate personalized messages for this contact.

${contactContext}

Steps:
${stepsDesc}

Personalize each message by referencing the signals and the summary of ${companyName}. The messages must form a coherent sequence.`,
}
