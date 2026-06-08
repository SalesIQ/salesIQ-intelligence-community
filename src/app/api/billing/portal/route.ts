import { NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getStripe } from '@/lib/stripe'
import { logError } from '@/lib/logger'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'

/** Open the Stripe billing portal so the admin can manage card / cancel. */
export async function POST() {
  try {
    const { workspaceId } = await requireAdmin()
    const sub = await prisma.workspaceSubscription.findUnique({
      where: { workspace_id: workspaceId },
    })
    if (!sub?.stripe_customer_id) {
      return NextResponse.json({ error: 'Aucun abonnement actif' }, { status: 400 })
    }
    const session = await getStripe().billingPortal.sessions.create({
      customer: sub.stripe_customer_id,
      return_url: `${APP_URL}/settings/billing`,
    })
    return NextResponse.json({ url: session.url })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Erreur'
    if (message === 'Unauthorized') return NextResponse.json({ error: message }, { status: 401 })
    if (message === 'Forbidden') return NextResponse.json({ error: message }, { status: 403 })
    logError('billing-portal', e)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
