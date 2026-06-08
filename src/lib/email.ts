/**
 * Email Provider — central email sending & reading.
 * Routes to Microsoft Graph or Google Gmail based on connected provider.
 * Appends user signature automatically.
 */

import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import { createNotification } from '@/lib/notifications'
import { graphGet, graphPost } from '@/lib/microsoft-graph'
import {
  gmailSend,
  gmailListMessages,
  gmailGetMessage,
  getHeader,
  getBodyPreview,
} from '@/lib/google-gmail'
import { logLeadActivity } from '@/lib/lead-activity'

/**
 * Detect which email provider is connected for the current workspace.
 */
export async function getEmailProvider(userId?: string): Promise<'microsoft' | 'google' | null> {
  const uid = userId || (await requireUser()).userId

  const connection = await prisma.oAuthConnection.findFirst({
    where: {
      user_id: uid,
      is_active: true,
      provider: { in: ['microsoft', 'google'] },
    },
    select: { provider: true },
  })

  if (!connection) return null
  return connection.provider as 'microsoft' | 'google'
}

/**
 * Get the user's email signature — from User first, fallback to WorkspaceProfile.
 */
async function getSignature(userId?: string): Promise<string> {
  try {
    const uid = userId || (await requireUser()).userId
    // Try user-level signature first
    const user = await prisma.user.findUnique({
      where: { id: uid },
      select: { signature: true, workspace_id: true },
    })
    if (user?.signature) return user.signature
    // Fallback to workspace profile signature
    if (user?.workspace_id) {
      const profile = await prisma.workspaceProfile.findUnique({
        where: { workspace_id: user.workspace_id },
        select: { signature: true },
      })
      if (profile?.signature) return profile.signature
    }
    return ''
  } catch {
    return ''
  }
}

/**
 * Send an email via the connected provider (Microsoft Graph or Gmail).
 * Automatically appends user signature.
 */
export async function sendEmail(
  to: string,
  subject: string,
  body: string,
  userId?: string,
): Promise<{ messageId: string } | null> {
  const uid = userId || (await requireUser()).userId
  const provider = await getEmailProvider(uid)

  if (!provider) {
    console.error('[email] No email provider connected')
    return null
  }

  // Append signature
  const signature = await getSignature(uid)
  const fullBody = signature ? `${body}<br/><br/>--<br/>${signature}` : body

  if (provider === 'microsoft') {
    return sendViaMicrosoftGraph(to, subject, fullBody, body, uid)
  }

  if (provider === 'google') {
    return sendViaGmail(to, subject, fullBody, body, uid)
  }

  return null
}

/**
 * Send email via Microsoft Graph API.
 */
async function sendViaMicrosoftGraph(
  to: string,
  subject: string,
  bodyWithSignature: string,
  bodyOriginal: string,
  userId: string,
): Promise<{ messageId: string } | null> {
  try {
    const result = await graphPost(
      '/me/sendMail',
      {
        message: {
          subject,
          body: { contentType: 'HTML', content: bodyWithSignature },
          toRecipients: [{ emailAddress: { address: to } }],
        },
        saveToSentItems: true,
      },
      userId,
    )

    const messageId = result?.id || `graph-${Date.now()}`

    // Store in messages table — original body WITHOUT signature
    try {
      const contact = await prisma.contact.findFirst({
        where: { email: to.toLowerCase() },
        select: { id: true, lead_id: true },
      })
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { workspace_id: true },
      })
      await prisma.message.create({
        data: {
          workspace_id: user?.workspace_id || userId,
          user_id: userId,
          lead_id: contact?.lead_id || null,
          contact_id: contact?.id || null,
          channel: 'email',
          direction: 'sent',
          subject,
          body: bodyOriginal,
          to_email: to,
        },
      })

      if (contact?.lead_id) {
        logLeadActivity({
          leadId: contact.lead_id,
          contactId: contact.id,
          userId,
          type: 'EMAIL_SENT',
          title: subject,
          description: `Email envoyé à ${to}`,
        })
      }
    } catch {
      /* don't fail the send */
    }

    return { messageId }
  } catch (error) {
    console.error(
      '[email] Microsoft Graph send failed:',
      error instanceof Error ? error.message : error,
    )
    return null
  }
}

/**
 * Send email via Gmail API.
 */
async function sendViaGmail(
  to: string,
  subject: string,
  bodyWithSignature: string,
  bodyOriginal: string,
  userId: string,
): Promise<{ messageId: string } | null> {
  try {
    const result = await gmailSend(to, subject, bodyWithSignature, userId)

    // Store in messages table — original body WITHOUT signature
    try {
      const contact = await prisma.contact.findFirst({
        where: { email: to.toLowerCase() },
        select: { id: true, lead_id: true },
      })
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { workspace_id: true },
      })
      await prisma.message.create({
        data: {
          workspace_id: user?.workspace_id || userId,
          user_id: userId,
          lead_id: contact?.lead_id || null,
          contact_id: contact?.id || null,
          channel: 'email',
          direction: 'sent',
          subject,
          body: bodyOriginal,
          to_email: to,
        },
      })

      if (contact?.lead_id) {
        logLeadActivity({
          leadId: contact.lead_id,
          contactId: contact.id,
          userId,
          type: 'EMAIL_SENT',
          title: subject,
          description: `Email envoyé à ${to}`,
        })
      }
    } catch {
      /* don't fail the send */
    }

    return result
  } catch (error) {
    console.error('[email] Gmail send failed:', error instanceof Error ? error.message : error)
    return null
  }
}

/**
 * Scan recent sent emails from the connected provider.
 */
export async function scanSentEmails(
  limit: number = 50,
  userId?: string,
): Promise<
  {
    id: string
    subject: string
    toDisplay: string
    body: string
    date: string
    hasReply: boolean
  }[]
> {
  const uid = userId || (await requireUser()).userId
  const provider = await getEmailProvider(uid)

  if (provider === 'microsoft') {
    return scanViaMicrosoftGraph(limit, uid)
  }

  if (provider === 'google') {
    return scanViaGmail(limit, uid)
  }

  return []
}

async function scanViaGmail(limit: number, userId: string) {
  try {
    const messageRefs = await gmailListMessages('in:sent', limit, userId)
    const results = []

    for (const ref of messageRefs.slice(0, limit)) {
      const msg = await gmailGetMessage(ref.id, userId)
      const to = getHeader(msg, 'To') || '—'
      const subject = getHeader(msg, 'Subject') || '(sans objet)'
      const date = getHeader(msg, 'Date') || ''

      results.push({
        id: msg.id || '',
        subject,
        toDisplay: to,
        body: getBodyPreview(msg),
        date,
        hasReply: false,
      })
    }

    return results
  } catch (error) {
    console.error('[email] Gmail scan failed:', error instanceof Error ? error.message : error)
    return []
  }
}

async function scanViaMicrosoftGraph(limit: number, userId: string) {
  try {
    const data = await graphGet(
      `/me/mailFolders/SentItems/messages?$top=${limit}&$orderby=sentDateTime desc&$select=id,subject,toRecipients,bodyPreview,sentDateTime,isRead,conversationId`,
      userId,
    )

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (data.value || []).map((e: any) => ({
      id: e.id || '',
      subject: e.subject || '(sans objet)',
      toDisplay:
        (e.toRecipients || [])
          .map((r: { emailAddress: { address: string } }) => r.emailAddress.address)
          .join(', ') || '—',
      body: e.bodyPreview || '',
      date: e.sentDateTime || '',
      hasReply: false, // Graph doesn't track this directly
    }))
  } catch (error) {
    console.error('[email] Scan failed:', error instanceof Error ? error.message : error)
    return []
  }
}

/**
 * Scan recent inbox (received) emails from the connected provider.
 * Returns emails with matched contact/lead info if available.
 */
export async function scanInboxEmails(
  limit: number = 50,
  userId?: string,
): Promise<
  {
    id: string
    subject: string
    from: string
    fromName: string | null
    body: string
    date: string
    contactId: string | null
    contactName: string | null
    leadId: string | null
    companyName: string | null
  }[]
> {
  const uid = userId || (await requireUser()).userId
  const provider = await getEmailProvider(uid)

  if (provider === 'microsoft') {
    return scanInboxViaMicrosoft(limit, uid)
  }

  if (provider === 'google') {
    return scanInboxViaGmail(limit, uid)
  }

  return []
}

async function scanInboxViaMicrosoft(limit: number, userId: string) {
  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    const data = await graphGet(
      `/me/mailFolders/Inbox/messages?$filter=receivedDateTime ge ${since}&$top=${limit}&$orderby=receivedDateTime desc&$select=id,subject,from,bodyPreview,receivedDateTime,conversationId`,
      userId,
    )

    const emails = data.value || []
    return matchEmailsWithContacts(
      emails.map((e: Record<string, unknown>) => ({
        id: e.id as string,
        subject: (e.subject as string) || '(sans objet)',
        from: (
          (e.from as Record<string, Record<string, string>>)?.emailAddress?.address || ''
        ).toLowerCase(),
        fromName: (e.from as Record<string, Record<string, string>>)?.emailAddress?.name || null,
        body: (e.bodyPreview as string) || '',
        date: (e.receivedDateTime as string) || '',
      })),
    )
  } catch (error) {
    console.error('[email] Inbox scan failed:', error instanceof Error ? error.message : error)
    return []
  }
}

async function scanInboxViaGmail(limit: number, userId: string) {
  try {
    const messageRefs = await gmailListMessages('in:inbox newer_than:7d', limit, userId)
    const emails = []

    for (const ref of messageRefs.slice(0, limit)) {
      const msg = await gmailGetMessage(ref.id, userId)
      const fromRaw = getHeader(msg, 'From') || ''
      const emailMatch = fromRaw.match(/<([^>]+)>/)
      const nameMatch = fromRaw.match(/^([^<]+)\s*</)

      emails.push({
        id: msg.id || '',
        subject: getHeader(msg, 'Subject') || '(sans objet)',
        from: (emailMatch?.[1] || fromRaw).toLowerCase().trim(),
        fromName: nameMatch?.[1]?.trim() || null,
        body: getBodyPreview(msg),
        date: getHeader(msg, 'Date') || '',
      })
    }

    return matchEmailsWithContacts(emails)
  } catch (error) {
    console.error(
      '[email] Gmail inbox scan failed:',
      error instanceof Error ? error.message : error,
    )
    return []
  }
}

async function matchEmailsWithContacts(
  emails: {
    id: string
    subject: string
    from: string
    fromName: string | null
    body: string
    date: string
  }[],
) {
  const senderEmails = [...new Set(emails.map((e) => e.from).filter(Boolean))]

  const contacts =
    senderEmails.length > 0
      ? await prisma.contact.findMany({
          where: { email: { in: senderEmails } },
          select: {
            id: true,
            email: true,
            full_name: true,
            lead_id: true,
            lead: { select: { company_name: true } },
          },
        })
      : []

  const contactsByEmail = new Map(contacts.map((c) => [c.email!.toLowerCase(), c]))

  return emails.map((e) => {
    const contact = contactsByEmail.get(e.from)
    return {
      ...e,
      contactId: contact?.id || null,
      contactName: contact?.full_name || null,
      leadId: contact?.lead_id || null,
      companyName: contact?.lead?.company_name || null,
    }
  })
}

/**
 * Check for email replies by looking at recent inbox emails
 * and matching them with cadence contacts.
 */
export async function checkEmailReplies(userId?: string): Promise<{ replies: number }> {
  const uid = userId || (await requireUser()).userId
  const provider = await getEmailProvider(uid)

  if (!provider) return { replies: 0 }

  if (provider === 'google') {
    return checkGmailReplies(uid)
  }

  try {
    // Get recent inbox emails (last 24h)
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const data = await graphGet(
      `/me/mailFolders/Inbox/messages?$filter=receivedDateTime ge ${since}&$top=50&$select=id,subject,from,bodyPreview,receivedDateTime,conversationId`,
      uid,
    )

    let replies = 0
    const emails = data.value || []
    if (emails.length === 0) return { replies: 0 }

    // Collect all sender emails from inbox
    const senderEmails = [
      ...new Set(
        emails
          .map((e: { from?: { emailAddress?: { address?: string } } }) =>
            e.from?.emailAddress?.address?.toLowerCase(),
          )
          .filter(Boolean) as string[],
      ),
    ]

    // Batch: find all matching contacts in one query
    const contacts = await prisma.contact.findMany({
      where: { email: { in: senderEmails } },
      select: { id: true, email: true, lead_id: true, workspace_id: true },
    })
    if (contacts.length === 0) return { replies: 0 }

    const contactsByEmail = new Map(contacts.map((c) => [c.email!.toLowerCase(), c]))
    const contactIds = contacts.map((c) => c.id)

    // Batch: find all sent email executions for these contacts in one query
    const sentExecs = await prisma.cadenceExecution.findMany({
      where: {
        contact_id: { in: contactIds },
        status: 'sent',
        step: { channel: 'email' },
      },
      orderBy: { sent_at: 'desc' },
      select: { id: true, cadence_id: true, contact_id: true },
    })

    // Group by contact_id (take most recent = first due to orderBy desc)
    const execByContactId = new Map<string, (typeof sentExecs)[0]>()
    for (const exec of sentExecs) {
      if (!execByContactId.has(exec.contact_id)) {
        execByContactId.set(exec.contact_id, exec)
      }
    }

    // Process matches
    for (const email of emails) {
      const fromEmail = email.from?.emailAddress?.address?.toLowerCase()
      if (!fromEmail) continue

      const contact = contactsByEmail.get(fromEmail)
      if (!contact) continue

      const exec = execByContactId.get(contact.id)
      if (!exec) continue

      // Mark as replied + skip remaining + store message
      await prisma.$transaction([
        prisma.cadenceExecution.update({
          where: { id: exec.id },
          data: { status: 'replied', replied_at: new Date() },
        }),
        prisma.cadenceExecution.updateMany({
          where: {
            cadence_id: exec.cadence_id,
            contact_id: exec.contact_id,
            status: 'scheduled',
          },
          data: { status: 'skipped' },
        }),
        prisma.message.create({
          data: {
            workspace_id: contact.workspace_id,
            user_id: uid,
            lead_id: contact.lead_id,
            contact_id: contact.id,
            channel: 'email',
            direction: 'received',
            subject: email.subject || null,
            body: '',
            body_preview: (email.bodyPreview || '').slice(0, 200),
            graph_message_id: email.id || null,
            from_email: fromEmail,
          },
        }),
      ])

      // Remove from map to avoid double-processing
      execByContactId.delete(contact.id)
      replies++
      console.log(`[email] Reply detected from ${fromEmail}`)

      // Notification
      createNotification({
        workspaceId: contact.workspace_id,
        type: 'reply_received',
        title: `Réponse reçue de ${fromEmail}`,
        message: email.subject || undefined,
        href: contact.lead_id ? `/crm/companies/${contact.lead_id}` : undefined,
      })
    }

    return { replies }
  } catch (error) {
    console.error('[email] Check replies failed:', error instanceof Error ? error.message : error)
    return { replies: 0 }
  }
}

/**
 * Check Gmail inbox for replies to cadence emails.
 * Same logic as the Microsoft version but using Gmail API.
 */
async function checkGmailReplies(userId: string): Promise<{ replies: number }> {
  try {
    // Get recent inbox emails (last 24h)
    const messageRefs = await gmailListMessages('in:inbox newer_than:1d', 50, userId)
    if (messageRefs.length === 0) return { replies: 0 }

    let replies = 0

    // Fetch full messages to get sender info
    const emails: { from: string; subject: string; body: string }[] = []
    for (const ref of messageRefs) {
      const msg = await gmailGetMessage(ref.id, userId)
      const from = getHeader(msg, 'From') || ''
      // Extract email from "Name <email@domain.com>" format
      const emailMatch = from.match(/<([^>]+)>/) || [null, from]
      emails.push({
        from: (emailMatch[1] || from).toLowerCase().trim(),
        subject: getHeader(msg, 'Subject') || '',
        body: getBodyPreview(msg),
      })
    }

    // Collect all sender emails
    const senderEmails = [...new Set(emails.map((e) => e.from).filter(Boolean))]

    // Batch: find all matching contacts
    const contacts = await prisma.contact.findMany({
      where: { email: { in: senderEmails } },
      select: { id: true, email: true, lead_id: true, workspace_id: true },
    })
    if (contacts.length === 0) return { replies: 0 }

    const contactsByEmail = new Map(contacts.map((c) => [c.email!.toLowerCase(), c]))
    const contactIds = contacts.map((c) => c.id)

    // Batch: find sent email executions for these contacts
    const sentExecs = await prisma.cadenceExecution.findMany({
      where: {
        contact_id: { in: contactIds },
        status: 'sent',
        step: { channel: 'email' },
      },
      orderBy: { sent_at: 'desc' },
      select: { id: true, cadence_id: true, contact_id: true },
    })

    const execByContactId = new Map<string, (typeof sentExecs)[0]>()
    for (const exec of sentExecs) {
      if (!execByContactId.has(exec.contact_id)) {
        execByContactId.set(exec.contact_id, exec)
      }
    }

    // Process matches
    for (const email of emails) {
      if (!email.from) continue

      const contact = contactsByEmail.get(email.from)
      if (!contact) continue

      const exec = execByContactId.get(contact.id)
      if (!exec) continue

      // Mark as replied + skip remaining + store message
      await prisma.$transaction([
        prisma.cadenceExecution.update({
          where: { id: exec.id },
          data: { status: 'replied', replied_at: new Date() },
        }),
        prisma.cadenceExecution.updateMany({
          where: {
            cadence_id: exec.cadence_id,
            contact_id: exec.contact_id,
            status: 'scheduled',
          },
          data: { status: 'skipped' },
        }),
        prisma.message.create({
          data: {
            workspace_id: contact.workspace_id,
            user_id: userId,
            lead_id: contact.lead_id,
            contact_id: contact.id,
            channel: 'email',
            direction: 'received',
            subject: email.subject || null,
            body: '',
            body_preview: (email.body || '').slice(0, 200),
            from_email: email.from,
          },
        }),
      ])

      execByContactId.delete(contact.id)
      replies++
      console.log(`[email] Gmail reply detected from ${email.from}`)

      createNotification({
        workspaceId: contact.workspace_id,
        type: 'reply_received',
        title: `Réponse reçue de ${email.from}`,
        message: email.subject || undefined,
        href: contact.lead_id ? `/crm/companies/${contact.lead_id}` : undefined,
      })
    }

    return { replies }
  } catch (error) {
    console.error(
      '[email] Gmail check replies failed:',
      error instanceof Error ? error.message : error,
    )
    return { replies: 0 }
  }
}
