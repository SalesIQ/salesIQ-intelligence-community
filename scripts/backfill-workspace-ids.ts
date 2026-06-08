/**
 * Backfill workspace_id on all tables that use 'default' as placeholder.
 * Run with: npx tsx scripts/backfill-workspace-ids.ts
 */
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import 'dotenv/config'

const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL!
const adapter = new PrismaPg({ connectionString })
const prisma = new PrismaClient({ adapter })

async function main() {
  // Find the real workspace
  const workspace = await prisma.workspace.findFirst()
  if (!workspace) {
    console.error('No workspace found. Create one first via /api/admin/users.')
    process.exit(1)
  }

  const wid = workspace.id
  console.log(`Using workspace: "${workspace.name}" (${wid})`)

  // Backfill Cadence
  const cadences = await prisma.cadence.updateMany({
    where: { workspace_id: 'default' },
    data: { workspace_id: wid },
  })
  console.log(`Cadences updated: ${cadences.count}`)

  // Backfill Contact (set workspace_id from their lead's workspace_id)
  const contacts = await prisma.$executeRaw`
    UPDATE contacts SET workspace_id = leads.workspace_id
    FROM leads WHERE contacts.lead_id = leads.id AND contacts.workspace_id = 'default'
  `
  console.log(`Contacts updated: ${contacts}`)

  // Backfill PipelineStage
  const stages = await prisma.pipelineStage.updateMany({
    where: { workspace_id: 'default' },
    data: { workspace_id: wid },
  })
  console.log(`PipelineStages updated: ${stages.count}`)

  // Backfill Deal
  const deals = await prisma.deal.updateMany({
    where: { workspace_id: 'default' },
    data: { workspace_id: wid },
  })
  console.log(`Deals updated: ${deals.count}`)

  // Backfill Message
  const messages = await prisma.message.updateMany({
    where: { workspace_id: 'default' },
    data: { workspace_id: wid },
  })
  console.log(`Messages updated: ${messages.count}`)

  // Backfill OAuthConnection
  const oauth = await prisma.oAuthConnection.updateMany({
    where: { workspace_id: 'default' },
    data: { workspace_id: wid },
  })
  console.log(`OAuthConnections updated: ${oauth.count}`)

  // Backfill WorkspaceProfile (unique constraint on workspace_id — delete 'default' if real one exists)
  const existingProfile = await prisma.workspaceProfile.findUnique({ where: { workspace_id: wid } })
  if (existingProfile) {
    const deleted = await prisma.workspaceProfile.deleteMany({ where: { workspace_id: 'default' } })
    console.log(`WorkspaceProfiles: real exists, deleted ${deleted.count} 'default' duplicates`)
  } else {
    const profiles = await prisma.workspaceProfile.updateMany({
      where: { workspace_id: 'default' },
      data: { workspace_id: wid },
    })
    console.log(`WorkspaceProfiles updated: ${profiles.count}`)
  }

  // Backfill Product
  const products = await prisma.product.updateMany({
    where: { workspace_id: 'default' },
    data: { workspace_id: wid },
  })
  console.log(`Products updated: ${products.count}`)

  // Backfill PipelineConfig (unique constraint on workspace_id)
  const existingConfig = await prisma.pipelineConfig.findUnique({ where: { workspace_id: wid } })
  if (existingConfig) {
    const deleted = await prisma.pipelineConfig.deleteMany({ where: { workspace_id: 'default' } })
    console.log(`PipelineConfigs: real exists, deleted ${deleted.count} 'default' duplicates`)
  } else {
    const configs = await prisma.pipelineConfig.updateMany({
      where: { workspace_id: 'default' },
      data: { workspace_id: wid },
    })
    console.log(`PipelineConfigs updated: ${configs.count}`)
  }

  // Backfill SearchHistory
  const searches = await prisma.searchHistory.updateMany({
    where: { workspace_id: 'default' },
    data: { workspace_id: wid },
  })
  console.log(`SearchHistory updated: ${searches.count}`)

  // Backfill PipelineRun
  const runs = await prisma.pipelineRun.updateMany({
    where: { workspace_id: 'default' },
    data: { workspace_id: wid },
  })
  console.log(`PipelineRuns updated: ${runs.count}`)

  console.log('\n✅ Backfill complete!')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
