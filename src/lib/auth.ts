import { createSupabaseServerClient } from './supabase-server'
import { prisma } from './prisma'

/**
 * Get the current user's workspace ID from Supabase auth → Prisma User lookup.
 * Returns null if not authenticated or user not found in DB.
 */
export async function getCurrentWorkspaceId(): Promise<string | null> {
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user?.email) return null

  const dbUser = await prisma.user.findUnique({
    where: { email: user.email },
    select: { workspace_id: true, is_active: true },
  })

  if (!dbUser?.is_active) return null
  return dbUser.workspace_id || null
}

/**
 * Get the current user's Prisma User id, or null if not authenticated.
 * Non-throwing — for use in layouts that render for both auth and app pages.
 */
export async function getCurrentUserId(): Promise<string | null> {
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user?.email) return null

  const dbUser = await prisma.user.findUnique({
    where: { email: user.email },
    select: { id: true, is_active: true },
  })

  if (!dbUser?.is_active) return null
  return dbUser.id
}

/**
 * Require a valid workspace ID. Throws if not authenticated.
 * Use this in ALL API routes and server-side pages.
 */
export async function requireWorkspaceId(): Promise<string> {
  const workspaceId = await getCurrentWorkspaceId()
  if (!workspaceId) throw new Error('Unauthorized')
  return workspaceId
}

/**
 * Get current user's ID and workspace ID. Throws if not authenticated.
 * Use this when you need to scope operations to the current user (e.g. OAuth connections).
 */
export async function requireUser(): Promise<{ userId: string; workspaceId: string }> {
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user?.email) throw new Error('Unauthorized')

  const dbUser = await prisma.user.findUnique({
    where: { email: user.email },
    select: { id: true, workspace_id: true, is_active: true },
  })

  if (!dbUser || !dbUser.is_active) throw new Error('Unauthorized')
  return { userId: dbUser.id, workspaceId: dbUser.workspace_id }
}

/**
 * Require the current user to be an admin. Returns workspace_id and user info.
 * Use this for admin-only operations (settings, team management, etc.).
 */
export async function requireAdmin(): Promise<{ userId: string; workspaceId: string }> {
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user?.email) throw new Error('Unauthorized')

  const dbUser = await prisma.user.findUnique({
    where: { email: user.email },
    select: { id: true, workspace_id: true, role: true, is_active: true },
  })

  if (!dbUser || !dbUser.is_active) throw new Error('Unauthorized')
  if (dbUser.role !== 'admin') throw new Error('Forbidden')

  return { userId: dbUser.id, workspaceId: dbUser.workspace_id }
}
