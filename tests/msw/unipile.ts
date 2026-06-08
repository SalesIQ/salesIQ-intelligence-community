import { http, HttpResponse } from 'msw'

const UNIPILE_BASE = /^https:\/\/api[\w-]*\.unipile\.com:\d+/

export const unipileHandlers = [
  // List accounts
  http.get(new RegExp(`${UNIPILE_BASE.source}/api/v1/accounts.*`), () => {
    return HttpResponse.json({
      items: [{ id: 'test-unipile-account', type: 'LINKEDIN', status: 'OK' }],
    })
  }),
  // Send LinkedIn message
  http.post(new RegExp(`${UNIPILE_BASE.source}/api/v1/chats.*/messages`), async () => {
    return HttpResponse.json({ id: 'msg-test-id', chat_id: 'chat-test-id' })
  }),
  // Send invitation
  http.post(new RegExp(`${UNIPILE_BASE.source}/api/v1/users/invite.*`), async () => {
    return HttpResponse.json({ invitation_id: 'inv-test-id' })
  }),
  // Send email
  http.post(new RegExp(`${UNIPILE_BASE.source}/api/v1/emails.*`), async () => {
    return HttpResponse.json({ id: 'email-test-id' })
  }),
  // Search profiles
  http.post(new RegExp(`${UNIPILE_BASE.source}/api/v1/linkedin/search.*`), async () => {
    return HttpResponse.json({ items: [], paging: { total_results: 0 } })
  }),
]
