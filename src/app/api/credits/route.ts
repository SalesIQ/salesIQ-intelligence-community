import { NextResponse } from 'next/server'
import { getCurrentWorkspaceId } from '@/lib/auth'
import { getCreditBalance } from '@/lib/credits/service'
import { getWorkspaceAccess } from '@/lib/billing/trial'
import { getSeatPrices } from '@/lib/billing/pricing'
import { isCloud } from '@/lib/edition'
import { prisma } from '@/lib/prisma'

/** Current credit balances for the signed-in workspace. Drives the sidebar
 *  indicator and the billing page. Outside the Cloud edition: `{ cloud: false }`. */
export async function GET() {
  if (!isCloud()) return NextResponse.json({ cloud: false })

  const workspaceId = await getCurrentWorkspaceId()
  if (!workspaceId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const [balance, workspace, sub, seatCount, access, seatPrice] = await Promise.all([
    getCreditBalance(workspaceId),
    prisma.workspace.findUnique({ where: { id: workspaceId }, select: { plan: true } }),
    prisma.workspaceSubscription.findUnique({ where: { workspace_id: workspaceId } }),
    prisma.user.count({ where: { workspace_id: workspaceId, is_active: true } }),
    getWorkspaceAccess(workspaceId),
    getSeatPrices(),
  ])

  return NextResponse.json({
    cloud: true,
    plan: workspace?.plan ?? 'free',
    ...balance,
    seatCount,
    seatPrice,
    trial: {
      state: access.state,
      productive: access.productive,
      trialEndsAt: access.trialEndsAt,
      daysRemaining: access.daysRemaining,
    },
    subscription: {
      status: sub?.status ?? 'none',
      seats: sub?.seats ?? seatCount,
      currency: sub?.currency ?? 'eur',
      periodEnd: sub?.current_period_end ?? null,
      subscribed: !!sub?.stripe_subscription_id && sub.status !== 'canceled',
    },
  })
}
