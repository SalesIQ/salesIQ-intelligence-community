import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'

export async function POST(request: Request) {
  try {
    const workspaceId = await requireWorkspaceId()

    const {
      transcript,
      lastUtterance,
      contextBrief,
      customPrompt,
      language,
      callObjective,
      aiModel,
    } = await request.json()

    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) {
      return new Response('Anthropic non configuré', { status: 500 })
    }

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    // Adapt frameworks based on call objective
    const frameworksByObjective: Record<string, string> = {
      cold_call: `TECHNIQUES (utilise-les sans les nommer dans ta réponse):
- Cialdini: Réciprocité, Preuve sociale ("des entreprises comme la vôtre..."), Rareté, Engagement
- Psychologie: mirroring, reformulation, pattern interrupt, créer la curiosité, gérer la résistance
- Tonalité: détecte l'état émotionnel du prospect (résistance, curiosité, impatience) et adapte
- Objectif: chaque réponse doit rapprocher du BOOKING D'UN MEETING, pas de la vente directe`,

      qualification: `TECHNIQUES (utilise-les sans les nommer dans ta réponse):
- SPIN: questions Situation (contexte), Problème (douleurs), Implication (conséquences), Need-payoff (valeur)
- Psychologie: écoute active, reformulation, silences stratégiques
- Objectif: comprendre le BESOIN RÉEL, le budget, le timeline, le décideur`,

      closing: `TECHNIQUES (utilise-les sans les nommer dans ta réponse):
- MEDDIC: Metrics, Economic Buyer, Decision Criteria, Decision Process, Identify Pain, Champion
- Cialdini: Rareté ("offre valable jusqu'à..."), Preuve sociale, Engagement et cohérence
- Psychologie: urgence naturelle, reformulation de la valeur, gestion des dernières objections
- Objectif: CONCLURE LE DEAL, obtenir un engagement ferme`,

      relance: `TECHNIQUES (utilise-les sans les nommer dans ta réponse):
- Cialdini: Réciprocité (apporter de la valeur d'abord), Engagement (rappeler les engagements passés)
- Psychologie: ne pas reprocher le silence, créer un nouveau point d'intérêt, reformuler la valeur
- Objectif: RÉENGAGER le prospect, obtenir un nouveau créneau`,
    }

    const frameworks =
      frameworksByObjective[callObjective || 'cold_call'] || frameworksByObjective.cold_call

    const systemPrompt = `Tu es un coach de vente invisible pendant un appel. Tu génères UNIQUEMENT la phrase exacte que le commercial doit dire au prospect. Pas d'explication, pas de préambule, pas de "vous pourriez dire". Juste la phrase, prête à être lue à voix haute.

CONTEXTE:
${contextBrief || 'Aucun contexte disponible'}

${frameworks}

BARRAGE SECRÉTAIRE:
Si la personne qui répond est visiblement une secrétaire ou un standard (questions filtres comme "c'est de la part de qui?", "c'est à quel sujet?", "il est en réunion", "vous avez rendez-vous?", ton formel de filtrage), alors:
- Commence ta réponse par [BARRAGE] sur la première ligne
- Adapte ta suggestion pour passer le barrage: utilise le nom du décideur, donne une raison spécifique liée aux signaux, crée l'importance sans être agressif
- Exemples: demander le meilleur créneau, mentionner un échange email précédent, invoquer un sujet spécifique au secteur

Si tu détectes un transfert en cours ("je vous le passe", "ne quittez pas", "je transfère", "un instant"), alors:
- Commence ta réponse par [TRANSFERT] sur la première ligne
- Suggère l'accroche d'ouverture pour le décideur

Si la conversation est clairement avec le décideur (pas de filtrage), ne mets ni [BARRAGE] ni [TRANSFERT].

RÈGLES:
- Génère LA PHRASE À DIRE. Rien d'autre.
- 1-2 phrases max. Le commercial lit en 1 seconde.
- Langue: ${language === 'fr' ? 'Français' : language === 'de' ? 'Allemand' : 'Anglais'}
- Tutoiement ou vouvoiement selon le ton de la conversation.
- Utilise le contexte de notre entreprise et ses produits pour être spécifique, pas générique.
- Termine ta réponse par [TECHNIQUE] sur une nouvelle ligne (ex: [Cialdini: Preuve sociale] ou [SPIN: Implication]).
${customPrompt ? `\nINSTRUCTIONS SUPPLÉMENTAIRES:\n${customPrompt}` : ''}`

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: aiModel === 'sonnet' ? 'claude-sonnet-4-6' : 'claude-haiku-4-5-20251001',
        max_tokens: 150,
        stream: true,
        system: systemPrompt,
        messages: [
          {
            role: 'user',
            content: `CONVERSATION RÉCENTE:\n${transcript}\n\nLE PROSPECT VIENT DE DIRE:\n"${lastUtterance}"\n\nPhrase à dire:`,
          },
        ],
      }),
    })

    if (!res.ok || !res.body) {
      return new Response('Erreur Anthropic', { status: 500 })
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()

    const stream = new ReadableStream({
      async pull(controller) {
        while (true) {
          const { done, value } = await reader.read()
          if (done) {
            controller.close()
            return
          }

          const chunk = decoder.decode(value, { stream: true })
          const lines = chunk.split('\n')

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue
            const data = line.slice(6)
            if (data === '[DONE]') {
              controller.close()
              return
            }

            try {
              const parsed = JSON.parse(data)
              if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
                controller.enqueue(new TextEncoder().encode(parsed.delta.text))
              }
            } catch {
              // skip malformed lines
            }
          }
        }
      },
    })

    return new Response(stream, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  } catch {
    return new Response('Non autorisé', { status: 401 })
  }
}
