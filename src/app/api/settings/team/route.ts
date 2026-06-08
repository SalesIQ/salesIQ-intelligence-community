import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin, requireWorkspaceId } from '@/lib/auth'
import { randomBytes } from 'crypto'
import { logError } from '@/lib/logger'
import { inngest } from '@/lib/inngest'

// GET — list workspace members + pending invitations
export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()

    const [users, invitations, workspace] = await Promise.all([
      prisma.user.findMany({
        where: { workspace_id: workspaceId },
        select: { id: true, email: true, role: true, is_active: true, created_at: true },
        orderBy: { created_at: 'asc' },
      }),
      prisma.invitation.findMany({
        where: { workspace_id: workspaceId, accepted_at: null },
        select: {
          id: true,
          email: true,
          role: true,
          token: true,
          expires_at: true,
          created_at: true,
        },
        orderBy: { created_at: 'desc' },
      }),
      prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { max_users: true, name: true },
      }),
    ])

    return NextResponse.json({ users, invitations, workspace })
  } catch (error) {
    logError('team-list', error)
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
}

// POST — create invitation (admin only)
export async function POST(req: NextRequest) {
  try {
    const { userId, workspaceId } = await requireAdmin()
    const { email, role = 'member' } = await req.json()

    if (!email?.trim()) {
      return NextResponse.json({ error: 'Email requis' }, { status: 400 })
    }

    if (!['admin', 'sender', 'viewer'].includes(role)) {
      return NextResponse.json({ error: 'Rôle invalide' }, { status: 400 })
    }

    // Check if user already in workspace
    const existingUser = await prisma.user.findUnique({ where: { email } })
    if (existingUser?.workspace_id === workspaceId) {
      return NextResponse.json(
        { error: 'Cet utilisateur fait déjà partie du workspace' },
        { status: 400 },
      )
    }

    // Check workspace user limit
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { max_users: true },
    })
    const currentCount = await prisma.user.count({ where: { workspace_id: workspaceId } })
    const pendingCount = await prisma.invitation.count({
      where: { workspace_id: workspaceId, accepted_at: null, expires_at: { gt: new Date() } },
    })
    if (workspace && currentCount + pendingCount >= workspace.max_users) {
      return NextResponse.json(
        { error: `Limite de ${workspace.max_users} utilisateurs atteinte` },
        { status: 400 },
      )
    }

    // Check if invitation already pending
    const existingInvite = await prisma.invitation.findFirst({
      where: {
        workspace_id: workspaceId,
        email,
        accepted_at: null,
        expires_at: { gt: new Date() },
      },
    })
    if (existingInvite) {
      return NextResponse.json(
        { error: 'Une invitation est déjà en attente pour cet email' },
        { status: 400 },
      )
    }

    // Create invitation (valid 7 days)
    const token = randomBytes(32).toString('hex')
    const expires_at = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

    const invitation = await prisma.invitation.create({
      data: {
        workspace_id: workspaceId,
        email: email.trim().toLowerCase(),
        role,
        token,
        expires_at,
      },
    })

    // Build invite link
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL || process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : 'http://localhost:3000'
    const inviteLink = `${baseUrl}/signup?invite=${token}&email=${encodeURIComponent(email)}`

    return NextResponse.json({
      success: true,
      invitation: {
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        expires_at: invitation.expires_at,
        inviteLink,
      },
    })
  } catch (error) {
    logError('team-invite', error)
    if (error instanceof Error && error.message === 'Forbidden') {
      return NextResponse.json({ error: 'Seuls les admins peuvent inviter' }, { status: 403 })
    }
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
}

// PATCH — change user role (admin only)
export async function PATCH(req: NextRequest) {
  try {
    const { userId: adminId, workspaceId } = await requireAdmin()
    const { userId, role } = await req.json()

    if (!userId || !role) {
      return NextResponse.json({ error: 'userId et role requis' }, { status: 400 })
    }

    if (!['admin', 'sender', 'viewer'].includes(role)) {
      return NextResponse.json({ error: 'Rôle invalide' }, { status: 400 })
    }

    if (userId === adminId && role !== 'admin') {
      return NextResponse.json(
        { error: 'Vous ne pouvez pas vous retirer le rôle admin' },
        { status: 400 },
      )
    }

    const user = await prisma.user.findFirst({
      where: { id: userId, workspace_id: workspaceId },
    })
    if (!user) {
      return NextResponse.json({ error: 'Utilisateur non trouvé' }, { status: 404 })
    }

    await prisma.user.update({
      where: { id: userId },
      data: { role },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    logError('team-role', error)
    if (error instanceof Error && error.message === 'Forbidden') {
      return NextResponse.json(
        { error: 'Seuls les admins peuvent changer les rôles' },
        { status: 403 },
      )
    }
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
}

// DELETE — revoke invitation or deactivate user (admin only)
export async function DELETE(req: NextRequest) {
  try {
    const { userId: adminId, workspaceId } = await requireAdmin()
    const { type, id } = await req.json()

    if (type === 'invitation') {
      const invitation = await prisma.invitation.findFirst({
        where: { id, workspace_id: workspaceId },
      })
      if (!invitation) {
        return NextResponse.json({ error: 'Invitation non trouvée' }, { status: 404 })
      }
      await prisma.invitation.delete({ where: { id } })
      return NextResponse.json({ success: true })
    }

    if (type === 'user') {
      if (id === adminId) {
        return NextResponse.json(
          { error: 'Vous ne pouvez pas vous désactiver vous-même' },
          { status: 400 },
        )
      }
      const user = await prisma.user.findFirst({
        where: { id, workspace_id: workspaceId },
      })
      if (!user) {
        return NextResponse.json({ error: 'Utilisateur non trouvé' }, { status: 404 })
      }
      await prisma.user.update({
        where: { id },
        data: { is_active: !user.is_active },
      })
      // Per-seat billing — sync the Stripe subscription quantity durably via
      // Inngest (retries + owner alert on failure). Best-effort.
      await inngest
        .send({ name: 'billing/sync-seats', data: { workspaceId } })
        .catch((err) => logError('team-delete', err))
      return NextResponse.json({ success: true, is_active: !user.is_active })
    }

    return NextResponse.json({ error: 'Type invalide' }, { status: 400 })
  } catch (error) {
    logError('team-delete', error)
    if (error instanceof Error && error.message === 'Forbidden') {
      return NextResponse.json(
        { error: "Seuls les admins peuvent gérer l'équipe" },
        { status: 403 },
      )
    }
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
}
