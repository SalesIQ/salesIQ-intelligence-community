import { NextResponse } from 'next/server'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import Anthropic from '@anthropic-ai/sdk'

export async function POST(request: Request) {
  try {
    const workspaceId = await requireWorkspaceId()

    const {
      contactName,
      companyName,
      industry,
      signals,
      jobTitle,
      aiSummary,
      salesName,
      salesCompany,
    } = await request.json()

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const client = new Anthropic()
    const msg = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 200,
      messages: [
        {
          role: 'user',
          content: `Génère TROIS éléments séparés pour un cold call B2B. Sépare-les avec ---.

PROSPECT:
- Contact: ${contactName}${jobTitle ? `, ${jobTitle}` : ''}
- Entreprise: ${companyName}
- Secteur: ${industry || 'Non spécifié'}
- Signaux: ${signals?.join('; ') || 'Aucun'}
${aiSummary ? `- Résumé: ${aiSummary.slice(0, 300)}` : ''}

COMMERCIAL:
- Nom: ${salesName || 'le commercial'}
- Entreprise: ${salesCompany || 'notre entreprise'}

FORMAT OBLIGATOIRE (3 parties séparées par ---):
Bonjour, ${salesName || 'le commercial'} de chez ${salesCompany || 'notre entreprise'}. Est-ce que je pourrais parler à [nom du prospect]? [phrase secrétaire]
---
Bonjour [Monsieur/Madame] [nom du prospect], [prénom du commercial] de chez [entreprise du commercial].
---
Je vous téléphone car [accroche prospect].

RÈGLES POUR LA PHRASE SECRÉTAIRE (partie 1):
- Commence par la demande de transfert puis UNE phrase qui crée l'importance
- Utilise du jargon business précis basé sur les signaux (restructuration, pôle commercial, dossier d'expansion, etc.)
- La secrétaire doit penser que c'est un interlocuteur attendu ou un dossier en cours
- Sois vague sur le "pourquoi" mais précis sur le "quoi" (mentionne un terme technique ou un projet spécifique)
- Exemples: "C'est au sujet de la restructuration de votre pôle commercial EMEA." / "C'est concernant le dossier d'expansion européenne, on devait faire un point." / "C'est par rapport à votre recrutement direction commerciale."

RÈGLES POUR L'ACCROCHE PROSPECT (partie 3):
- UNE SEULE phrase après "Je vous téléphone car". Courte. 15 mots maximum.
- Parle UNIQUEMENT du prospect, de son entreprise, de son activité
- Crée un flou volontaire. Le prospect se dit "de quoi il veut me parler exactement?"
- Mentionne un signal concret du prospect
- Ce n'est PAS une question. Phrase déclarative qui ouvre la curiosité.
- Ne JAMAIS mentionner le produit, la solution, ou l'entreprise du commercial
- Ton naturel, conversationnel, pas corporate`,
        },
      ],
    })

    const text = msg.content[0].type === 'text' ? msg.content[0].text : ''
    const parts = text.split('---').map((p) => p.trim())

    return NextResponse.json({
      success: true,
      gatekeeper: parts[0] || '',
      intro: parts[1] || '',
      question: parts[2] || '',
    })
  } catch (err) {
    console.error('Generate opener error:', err)
    return NextResponse.json({ error: 'Erreur lors de la génération' }, { status: 500 })
  }
}
