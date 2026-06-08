import type { CadencePrompts, ContactContext, SenderProfile } from './types'

export const cadencePromptsFr: CadencePrompts = {
  buildSenderContext: (p: SenderProfile) =>
    p.companyName || p.description
      ? `TU REPRÉSENTES : ${p.companyName || 'ton entreprise'}
${p.description ? `CE QUE TU FAIS : ${p.description}` : ''}
${p.valueProp ? `PROPOSITION DE VALEUR : ${p.valueProp}` : ''}
${p.tone ? `TON SOUHAITÉ : ${p.tone}` : ''}
${p.avoidWords ? `MOTS À ÉVITER : ${p.avoidWords}` : ''}`
      : '',

  buildContactContext: (c: ContactContext) => `CONTACT : ${c.contactName} (${c.contactTitle})
ENTREPRISE : ${c.companyName}
${c.industry ? `SECTEUR : ${c.industry}` : ''}
${c.country ? `PAYS : ${c.country}` : ''}
${c.aiSummary ? `RÉSUMÉ IA : ${c.aiSummary}` : ''}
${c.aiReason ? `RAISON DE CONTACTER : ${c.aiReason}` : ''}
${c.signals ? `SIGNAUX DÉTECTÉS : ${c.signals}` : 'Aucun signal détecté'}`,

  buildGuidelinesBlock: (guidelines: string) =>
    guidelines ? `\nINSTRUCTIONS SPÉCIFIQUES :\n${guidelines}` : '',

  buildSystemPrompt: (senderContext: string, guidelinesBlock: string) =>
    `Tu es un expert en prospection B2B outbound. Tu génères des messages de prospection ultra-personnalisés.

${senderContext}

Règles :
- Tutoiement interdit, vouvoiement uniquement
- Messages courts et percutants (max 100 mots pour emails, max 50 mots pour LinkedIn)
- OBLIGATOIRE : chaque message doit référencer un signal ou une info spécifique sur l'entreprise du contact
- Ton professionnel mais humain, pas de corporate bullshit
- Pour LinkedIn invite : NE PAS générer de message (l'invitation est envoyée sans note)
- Pour les emails : inclure un objet (subject) accrocheur
- Personnalise avec le vrai prénom et le vrai nom de l'entreprise (pas de variables)
${guidelinesBlock}

Retourne UNIQUEMENT du JSON valide :
{
  "steps": [
    { "step_number": 1, "subject": "objet email ou null", "message": "corps du message" }
  ]
}`,

  buildUserMessage: (contactContext: string, stepsDesc: string, companyName: string) =>
    `Génère les messages personnalisés pour ce contact.

${contactContext}

Étapes :
${stepsDesc}

Personnalise chaque message en référençant les signaux et le résumé de ${companyName}. Les messages doivent former une séquence cohérente.`,
}
