import { prisma } from '@/lib/prisma'
import { FIXED_FEED_SOURCES } from './feed-sources'
import type { DetectedSignalType } from '@prisma/client'

/**
 * Seed the SignalFeedSource table with fixed RSS feeds.
 * Upserts by rssUrl to avoid duplicates.
 */
export async function seedFeedSources(): Promise<{ created: number; updated: number }> {
  let created = 0
  let updated = 0

  for (const source of FIXED_FEED_SOURCES) {
    const existing = await prisma.signalFeedSource.findFirst({
      where: { rssUrl: source.rssUrl },
    })

    if (existing) {
      await prisma.signalFeedSource.update({
        where: { id: existing.id },
        data: {
          name: source.name,
          signalType: source.signalType as DetectedSignalType,
          language: source.language,
          geo: source.geo,
          isActive: true,
        },
      })
      updated++
    } else {
      await prisma.signalFeedSource.create({
        data: {
          name: source.name,
          signalType: source.signalType as DetectedSignalType,
          rssUrl: source.rssUrl,
          language: source.language,
          geo: source.geo,
          isActive: true,
        },
      })
      created++
    }
  }

  console.log(`[Seed] Feed sources: ${created} created, ${updated} updated`)
  return { created, updated }
}
