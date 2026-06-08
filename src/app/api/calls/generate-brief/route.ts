import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import Anthropic from '@anthropic-ai/sdk'

export async function POST() {
  try {
    const workspaceId = await requireWorkspaceId()

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const profile = await prisma.workspaceProfile.findUnique({
      where: { workspace_id: workspaceId },
      include: { products: { where: { is_active: true } } },
    })

    if (!profile) {
      return NextResponse.json({ error: 'Profil non configuré' }, { status: 400 })
    }

    // Build the full profile text
    const fullText = [
      profile.company_name ? `Entreprise: ${profile.company_name}` : null,
      profile.description ? `Description: ${profile.description}` : null,
      profile.value_prop ? `Proposition de valeur: ${profile.value_prop}` : null,
      profile.target_icp ? `Client idéal: ${profile.target_icp}` : null,
      profile.products.length > 0
        ? `Produits/Services:\n${profile.products
            .map(
              (p) =>
                `- ${p.name}: ${p.description || ''}${p.key_benefits ? ` (avantages: ${p.key_benefits})` : ''}`,
            )
            .join('\n')}`
        : null,
    ]
      .filter(Boolean)
      .join('\n\n')

    if (!fullText.trim()) {
      return NextResponse.json({ error: 'Profil vide' }, { status: 400 })
    }

    const client = new Anthropic()
    const msg = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 400,
      messages: [
        {
          role: 'user',
          content: `Résume cette fiche entreprise en un brief de 200 mots maximum, optimisé pour un coach de vente IA qui doit aider un commercial pendant un appel. Inclus: ce que l'entreprise vend, à qui, la proposition de valeur clé, les arguments de vente principaux. Pas de phrases inutiles, que du concret utilisable pendant un appel.\n\n${fullText}`,
        },
      ],
    })

    const brief = msg.content[0].type === 'text' ? msg.content[0].text : ''

    // Save the brief
    await prisma.workspaceProfile.update({
      where: { workspace_id: workspaceId },
      data: { call_coaching_brief: brief },
    })

    return NextResponse.json({ success: true, brief })
  } catch (err) {
    console.error('Generate brief error:', err)
    return NextResponse.json({ error: 'Erreur lors de la génération' }, { status: 500 })
  }
}
