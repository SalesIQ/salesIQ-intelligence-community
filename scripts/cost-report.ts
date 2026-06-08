/**
 * Aggregate the ApiUsageEvent ledger into a per-workspace cost report.
 *
 * Usage:
 *   npx tsx scripts/cost-report.ts [--days=30]
 *
 * Targets whatever DATABASE_URL points to. For production figures:
 *   op run --env-file=.env.local -- bash -c \
 *     'DATABASE_URL="$DIRECT_URL" npx tsx scripts/cost-report.ts --days=30'
 *
 * Pure read-only reporting — used to measure the real cost of a workspace
 * before pricing decisions.
 */
import { config as loadEnv } from 'dotenv'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

loadEnv({ path: '.env.local' })
loadEnv({ path: '.env' })

function getPrisma(): PrismaClient {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL not set')
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
}

const eur = (n: number) => `€${n.toFixed(4)}`

async function main() {
  const daysArg = process.argv.find((a) => a.startsWith('--days='))
  const days = daysArg ? Math.max(1, parseInt(daysArg.split('=')[1] || '30', 10)) : 30
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000)

  const prisma = getPrisma()
  const events = await prisma.apiUsageEvent.findMany({
    where: { created_at: { gte: since } },
    select: {
      workspace_id: true,
      provider: true,
      operation: true,
      input_tokens: true,
      output_tokens: true,
      units: true,
      cost_eur: true,
    },
  })

  if (events.length === 0) {
    console.log(`No API usage events in the last ${days} days.`)
    await prisma.$disconnect()
    return
  }

  const wsNames = new Map<string, string>()
  for (const w of await prisma.workspace.findMany({ select: { id: true, name: true } })) {
    wsNames.set(w.id, w.name)
  }

  // Aggregate per workspace.
  interface Agg {
    cost: number
    calls: number
    inTok: number
    outTok: number
    byProvider: Map<string, { cost: number; calls: number }>
    byOperation: Map<string, { cost: number; calls: number }>
  }
  const byWorkspace = new Map<string, Agg>()
  const blank = (): Agg => ({
    cost: 0,
    calls: 0,
    inTok: 0,
    outTok: 0,
    byProvider: new Map(),
    byOperation: new Map(),
  })

  for (const e of events) {
    const agg = byWorkspace.get(e.workspace_id) ?? blank()
    agg.cost += e.cost_eur
    agg.calls += 1
    agg.inTok += e.input_tokens
    agg.outTok += e.output_tokens
    const p = agg.byProvider.get(e.provider) ?? { cost: 0, calls: 0 }
    p.cost += e.cost_eur
    p.calls += 1
    agg.byProvider.set(e.provider, p)
    const o = agg.byOperation.get(e.operation) ?? { cost: 0, calls: 0 }
    o.cost += e.cost_eur
    o.calls += 1
    agg.byOperation.set(e.operation, o)
    byWorkspace.set(e.workspace_id, agg)
  }

  const rows = [...byWorkspace.entries()].sort((a, b) => b[1].cost - a[1].cost)
  const total = rows.reduce((s, [, a]) => s + a.cost, 0)

  console.log('')
  console.log(`API cost report — last ${days} days (${events.length} events)`)
  console.log('═'.repeat(64))

  for (const [wsId, agg] of rows) {
    console.log('')
    console.log(`▸ ${wsNames.get(wsId) ?? wsId}`)
    console.log(
      `  Total: ${eur(agg.cost)}  ·  ${agg.calls} calls  ·  ` +
        `${agg.inTok.toLocaleString()} in / ${agg.outTok.toLocaleString()} out tokens`,
    )
    console.log('  By provider:')
    for (const [prov, v] of [...agg.byProvider.entries()].sort((a, b) => b[1].cost - a[1].cost)) {
      console.log(
        `    ${prov.padEnd(14)} ${eur(v.cost).padStart(12)}  (${v.calls} calls, ` +
          `${eur(v.cost / v.calls)}/call)`,
      )
    }
    console.log('  By operation:')
    for (const [op, v] of [...agg.byOperation.entries()].sort((a, b) => b[1].cost - a[1].cost)) {
      console.log(
        `    ${op.padEnd(22)} ${eur(v.cost).padStart(12)}  (${v.calls} calls, ` +
          `${eur(v.cost / v.calls)}/call)`,
      )
    }
  }

  console.log('')
  console.log('═'.repeat(64))
  console.log(`TOTAL: ${eur(total)} across ${rows.length} workspace(s)`)
  console.log(`Average per workspace: ${eur(total / rows.length)}`)
  console.log('')

  await prisma.$disconnect()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
