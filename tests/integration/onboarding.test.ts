import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest'
import { factories } from '../helpers/factories'
import { getTestPrisma, truncate, disconnectTestPrisma } from '../helpers/db'
import { getConnectionStatus, pathRequiresOnboarding } from '@/lib/onboarding'

const TABLES = ['oauth_connections', 'users', 'workspaces']

/** Create an active OAuth connection row for a user. */
function connect(userId: string, workspaceId: string, provider: string, isActive = true) {
  return getTestPrisma().oAuthConnection.create({
    data: {
      user_id: userId,
      workspace_id: workspaceId,
      provider,
      access_token: 'test-token',
      is_active: isActive,
    },
  })
}

describe('onboarding connection gate', () => {
  afterAll(() => disconnectTestPrisma())
  beforeEach(() => truncate(TABLES))

  describe('getConnectionStatus', () => {
    it('reports nothing connected for a fresh user', async () => {
      const user = await factories.user()
      const status = await getConnectionStatus(user.id)
      expect(status).toEqual({ hasEmail: false, hasLinkedIn: false, complete: false })
    })

    it('email alone is not complete', async () => {
      const user = await factories.user()
      await connect(user.id, user.workspace_id, 'microsoft')
      const status = await getConnectionStatus(user.id)
      expect(status).toMatchObject({ hasEmail: true, hasLinkedIn: false, complete: false })
    })

    it('LinkedIn alone is not complete', async () => {
      const user = await factories.user()
      await connect(user.id, user.workspace_id, 'linkedin_unipile')
      const status = await getConnectionStatus(user.id)
      expect(status).toMatchObject({ hasEmail: false, hasLinkedIn: true, complete: false })
    })

    it('email + LinkedIn is complete', async () => {
      const user = await factories.user()
      await connect(user.id, user.workspace_id, 'google')
      await connect(user.id, user.workspace_id, 'linkedin_unipile')
      const status = await getConnectionStatus(user.id)
      expect(status).toEqual({ hasEmail: true, hasLinkedIn: true, complete: true })
    })

    it('counts outlook_unipile as an email provider', async () => {
      const user = await factories.user()
      await connect(user.id, user.workspace_id, 'outlook_unipile')
      await connect(user.id, user.workspace_id, 'linkedin_unipile')
      expect((await getConnectionStatus(user.id)).complete).toBe(true)
    })

    it('ignores inactive connections', async () => {
      const user = await factories.user()
      await connect(user.id, user.workspace_id, 'microsoft', false)
      await connect(user.id, user.workspace_id, 'linkedin_unipile', false)
      const status = await getConnectionStatus(user.id)
      expect(status).toEqual({ hasEmail: false, hasLinkedIn: false, complete: false })
    })
  })

  describe('pathRequiresOnboarding', () => {
    it('gates the productive app pages', () => {
      for (const p of ['/', '/discovery', '/crm/companies', '/pipeline', '/cadences']) {
        expect(pathRequiresOnboarding(p)).toBe(true)
      }
    })

    it('exempts auth, legal and settings pages', () => {
      for (const p of [
        '/login',
        '/signup',
        '/privacy',
        '/terms',
        '/dpa',
        '/settings',
        '/settings/connections',
        '/settings/billing',
      ]) {
        expect(pathRequiresOnboarding(p)).toBe(false)
      }
    })

    it('does not gate an empty pathname', () => {
      expect(pathRequiresOnboarding('')).toBe(false)
    })
  })
})
