import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { createClient } from '@supabase/supabase-js'
import { seedDefaultStages } from '@/lib/seed-pipeline'
import { logError } from '@/lib/logger'
import { startTrial } from '@/lib/billing/trial'
import { inngest } from '@/lib/inngest'
import { z } from 'zod'

const signupSchema = z.object({
  email: z.string().email('Email invalide').max(255),
  password: z.string().min(8, 'Le mot de passe doit contenir au moins 8 caractères').max(128),
  workspaceName: z.string().max(100).optional(),
  inviteToken: z.string().max(255).optional(),
})

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const parsed = signupSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 })
    }
    const { email, password, workspaceName, inviteToken } = parsed.data

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({ where: { email } })
    if (existingUser) {
      return NextResponse.json({ error: 'Un compte existe déjà avec cet email' }, { status: 400 })
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    )

    let workspaceId: string
    let role = 'admin'

    if (inviteToken) {
      // ── Invited signup ──────────────────────────────────────────────
      const invitation = await prisma.invitation.findUnique({
        where: { token: inviteToken },
        include: { workspace: true },
      })

      if (!invitation) {
        return NextResponse.json({ error: 'Invitation invalide' }, { status: 400 })
      }
      if (invitation.accepted_at) {
        return NextResponse.json({ error: 'Cette invitation a déjà été utilisée' }, { status: 400 })
      }
      if (invitation.expires_at < new Date()) {
        return NextResponse.json({ error: 'Cette invitation a expiré' }, { status: 400 })
      }
      if (invitation.email.toLowerCase() !== email.toLowerCase()) {
        return NextResponse.json(
          { error: "Cet email ne correspond pas à l'invitation" },
          { status: 400 },
        )
      }

      // Check workspace user limit
      const userCount = await prisma.user.count({
        where: { workspace_id: invitation.workspace_id },
      })
      if (userCount >= invitation.workspace.max_users) {
        return NextResponse.json(
          { error: "Nombre maximum d'utilisateurs atteint pour ce workspace" },
          { status: 400 },
        )
      }

      workspaceId = invitation.workspace_id
      role = invitation.role

      // Mark invitation as accepted
      await prisma.invitation.update({
        where: { id: invitation.id },
        data: { accepted_at: new Date() },
      })
    } else {
      // ── Self-signup ─────────────────────────────────────────────────
      // If the user didn't provide a workspace name, derive one from their
      // email local-part so solo self-hosters don't have to think about
      // multi-workspace naming on day one.
      const finalWorkspaceName =
        workspaceName?.trim() ||
        (() => {
          const localPart = email.split('@')[0] ?? ''
          const friendly = localPart
            .replace(/[._-]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase())
            .trim()
          return friendly ? `${friendly}'s workspace` : 'My workspace'
        })()

      // Create workspace
      const workspace = await prisma.workspace.create({
        data: { name: finalWorkspaceName, max_users: 5 },
      })
      workspaceId = workspace.id

      // Create default workspace profile
      await prisma.workspaceProfile.create({
        data: { workspace_id: workspaceId },
      })

      // Seed default pipeline stages
      await seedDefaultStages(workspaceId)

      // Start the card-less 14-day trial (Cloud only; no-op self-hosted).
      await startTrial(workspaceId)
    }

    // Create Supabase auth user
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    })

    if (authError) {
      return NextResponse.json({ error: authError.message }, { status: 400 })
    }

    // Create Prisma user
    await prisma.user.create({
      data: {
        email,
        workspace_id: workspaceId,
        role,
      },
    })

    // Invited signup adds a seat — sync per-seat billing durably via Inngest
    // (retries + owner alert on failure). Best-effort: never block signup.
    if (inviteToken) {
      await inngest
        .send({ name: 'billing/sync-seats', data: { workspaceId } })
        .catch((err) => logError('signup', err))
    }

    // Self-signup starts a free trial — alert the product owner (Cloud only;
    // a no-op when Resend env vars are unset). Best-effort: never block signup.
    if (!inviteToken) {
      await inngest
        .send({ name: 'owner/trial-started', data: { workspaceId, email } })
        .catch((err) => logError('signup', err))
    }

    return NextResponse.json({
      success: true,
      userId: authData.user?.id,
      workspaceId,
    })
  } catch (error) {
    logError('signup', error)
    const message = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
