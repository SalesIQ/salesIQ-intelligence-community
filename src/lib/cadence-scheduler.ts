/**
 * Cadence Scheduler — calculates randomized send times for anti-ban.
 *
 * Used by the daily cron to reschedule due executions with human-like timing:
 * - Random delays between 2–25 minutes
 * - Every 5th send gets a long pause (30–60 minutes)
 * - LinkedIn invites scheduled at least 30 min after last LinkedIn message
 * - Random start offset (0–180 min from cron trigger)
 */

/**
 * Calculate a random start time offset (0–180 minutes from now).
 * Simulates starting work between 8h30 and 11h30.
 */
export function getRandomStartOffset(): number {
  return Math.floor(Math.random() * 180) // 0–180 minutes
}

/**
 * Generate scheduled timestamps for a queue of sends.
 * @param count — number of sends to schedule
 * @param startTime — base start time
 * @returns array of Date timestamps, one per send
 */
export function generateSendTimes(count: number, startTime: Date): Date[] {
  if (count === 0) return []

  const times: Date[] = []
  let cursor = new Date(startTime)

  for (let i = 0; i < count; i++) {
    times.push(new Date(cursor))

    // Every 5th send: long pause (30–60 min)
    // Otherwise: short pause (2–25 min)
    const isLongPause = (i + 1) % 5 === 0
    const delayMinutes = isLongPause
      ? 30 + Math.floor(Math.random() * 31) // 30–60
      : 2 + Math.floor(Math.random() * 24) // 2–25

    cursor = new Date(cursor.getTime() + delayMinutes * 60 * 1000)
  }

  return times
}

/**
 * Calculate the end time of a queue (last send time).
 */
export function getQueueEndTime(times: Date[]): Date {
  if (times.length === 0) return new Date()
  return times[times.length - 1]
}

/**
 * Ensure a minimum gap between two queues.
 * Returns a start time that is at least `gapMinutes` after `previousEnd`.
 */
export function ensureGap(previousEnd: Date, desiredStart: Date, gapMinutes: number): Date {
  const minStart = new Date(previousEnd.getTime() + gapMinutes * 60 * 1000)
  return minStart > desiredStart ? minStart : desiredStart
}
