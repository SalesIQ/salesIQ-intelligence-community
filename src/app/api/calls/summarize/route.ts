import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import Anthropic from '@anthropic-ai/sdk'

export async function POST(request: Request) {
  try {
    const { userId, workspaceId } = await requireUser()

    const {
      callSessionId,
      transcript,
      contactName,
      companyName,
      summary: existingSummary,
      leadId,
      contactId,
      duration,
    } = await request.json()

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    // If summary is provided (user edited), save it and persist the session
    if (existingSummary) {
      // Update or create call session
      if (callSessionId) {
        await prisma.callSession.update({
          where: { id: callSessionId },
          data: { summary: existingSummary, ended_at: new Date() },
        })
      }

      // Push to lead activity as a message
      if (leadId) {
        await prisma.message.create({
          data: {
            workspace_id: workspaceId,
            user_id: userId,
            lead_id: leadId,
            contact_id: contactId || null,
            channel: 'phone',
            direction: 'sent',
            subject: `Appel — ${contactName}`,
            body: existingSummary,
            from_email: 'system',
          },
        })
      }

      return NextResponse.json({ success: true, summary: existingSummary })
    }

    // Generate summary from transcript and create CallSession
    const transcriptText = (transcript || [])
      .map(
        (t: { speaker: number; text: string }) =>
          `${t.speaker === 0 ? 'Prospect' : 'Commercial'}: ${t.text}`,
      )
      .join('\n')

    // Create CallSession in DB
    const session = await prisma.callSession.create({
      data: {
        workspace_id: workspaceId,
        user_id: userId,
        lead_id: leadId || null,
        contact_id: contactId || null,
        status: 'completed',
        duration_s: duration || null,
        transcript: transcript || [],
        ended_at: new Date(),
      },
    })

    if (!transcriptText.trim()) {
      return NextResponse.json({
        success: true,
        summary: 'Aucune transcription disponible.',
        callSessionId: session.id,
      })
    }

    const client = new Anthropic()
    const msg = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 300,
      messages: [
        {
          role: 'user',
          content: `Résume cet appel téléphonique de prospection en 3-5 lignes maximum. Inclus:
- Le sujet principal de la conversation
- Les points clés mentionnés par le prospect
- Le résultat (meeting booké? rappel prévu? pas intéressé?)
- La prochaine action à faire

Contact: ${contactName} (${companyName})

TRANSCRIPTION:
${transcriptText}

Résumé:`,
        },
      ],
    })

    const summary = msg.content[0].type === 'text' ? msg.content[0].text : ''

    // Update session with summary
    await prisma.callSession.update({
      where: { id: session.id },
      data: { summary },
    })

    return NextResponse.json({ success: true, summary, callSessionId: session.id })
  } catch (err) {
    console.error('Summarize error:', err)
    return NextResponse.json({ error: 'Erreur lors du résumé' }, { status: 500 })
  }
}
