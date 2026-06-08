import { serve } from 'inngest/next'
import { inngest } from '@/lib/inngest'
import { importLinkedInPeople } from '@/lib/inngest/import-linkedin-people'
import { enrichLeadsBulk } from '@/lib/inngest/enrich-leads-bulk'
import { enrichCadenceContacts } from '@/lib/inngest/enrich-cadence-contacts'
import { cadenceDispatcher } from '@/lib/inngest/cadence-dispatcher'
import { cadenceSendWorker } from '@/lib/inngest/cadence-send-worker'
import { cadenceCheckReplies } from '@/lib/inngest/cadence-replies'
import { tenderCollection } from '@/lib/inngest/tender-collection'
import {
  ownerNotifyTrialStarted,
  ownerNotifySubscriptionStarted,
  ownerNotifyCreditsPurchased,
  ownerNotifySeatSyncFailed,
} from '@/lib/inngest/owner-notifications'
import { syncSeatsFn } from '@/lib/inngest/sync-seats'
import { reconcileSeats } from '@/lib/inngest/reconcile-seats'
import { sweepUnipile } from '@/lib/inngest/sweep-unipile'

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    importLinkedInPeople,
    enrichLeadsBulk,
    enrichCadenceContacts,
    cadenceDispatcher,
    cadenceSendWorker,
    cadenceCheckReplies,
    tenderCollection,
    ownerNotifyTrialStarted,
    ownerNotifySubscriptionStarted,
    ownerNotifyCreditsPurchased,
    ownerNotifySeatSyncFailed,
    syncSeatsFn,
    reconcileSeats,
    sweepUnipile,
  ],
})
