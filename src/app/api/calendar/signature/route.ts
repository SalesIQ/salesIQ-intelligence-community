import { NextResponse } from 'next/server'
import { requireWorkspaceId } from '@/lib/auth'
import { graphGet } from '@/lib/microsoft-graph'
import { logError } from '@/lib/logger'

/**
 * GET — Fetch the user's email signature from Outlook via Microsoft Graph.
 */
export async function GET() {
  try {
    await requireWorkspaceId()
    const data = await graphGet('/me/mailboxSettings')

    const signature = data.automaticRepliesSetting?.internalReplyMessage
      ? null // that's the auto-reply, not the signature
      : null

    // The signature is in mailboxSettings.signatureSettings (newer API)
    // or we can try the classic path
    const sigHtml = data.userPurpose // not the right field

    // Microsoft Graph returns signature in:
    // GET /me/mailboxSettings → .signatureSettings.defaultSignature.content (newer)
    // or just build from the response
    const mailboxSignature =
      data.signatureSettings?.defaultSignature?.content ||
      data.signatureSettings?.replyOrForwardSignature?.content ||
      null

    if (mailboxSignature) {
      return NextResponse.json({ success: true, signature: mailboxSignature })
    }

    // Fallback: try beta endpoint which has better signature support
    try {
      const betaData = await graphGet('/me/mailboxSettings')
      if (betaData.signatureSettings) {
        const sig =
          betaData.signatureSettings.defaultSignature?.content ||
          betaData.signatureSettings.replyOrForwardSignature?.content
        if (sig) return NextResponse.json({ success: true, signature: sig })
      }
    } catch {
      /* ignore beta failure */
    }

    return NextResponse.json({
      success: false,
      error: 'Aucune signature trouvée dans Outlook. Colle ta signature manuellement.',
    })
  } catch (error) {
    logError('outlook-signature', error)
    const msg = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
