import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { createClient } from '@supabase/supabase-js'
import { logError } from '@/lib/logger'

export async function POST(req: NextRequest) {
  try {
    // Protected by ADMIN_API_SECRET — only for superadmin operations
    const authHeader = req.headers.get('authorization')
    const adminSecret = process.env.ADMIN_API_SECRET
    if (!adminSecret || authHeader !== `Bearer ${adminSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { email, password, workspaceName } = await req.json()

    if (!email || !password || !workspaceName) {
      return NextResponse.json(
        { error: 'email, password et workspaceName requis' },
        { status: 400 },
      )
    }

    // Use service role key for admin operations
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    )

    // Create Supabase auth user
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    })

    if (authError) {
      return NextResponse.json({ error: authError.message }, { status: 400 })
    }

    // Create or find workspace
    let workspace = await prisma.workspace.findFirst({ where: { name: workspaceName } })
    if (!workspace) {
      workspace = await prisma.workspace.create({ data: { name: workspaceName } })
    }

    // Create user linked to workspace
    await prisma.user.create({
      data: {
        email,
        workspace_id: workspace.id,
        role: 'admin',
      },
    })

    return NextResponse.json({
      success: true,
      userId: authData.user?.id,
      workspaceId: workspace.id,
    })
  } catch (error) {
    logError('admin-create-user', error)
    const message = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
