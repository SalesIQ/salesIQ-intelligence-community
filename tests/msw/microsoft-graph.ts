import { http, HttpResponse } from 'msw'

export const microsoftGraphHandlers = [
  http.all('https://graph.microsoft.com/*', () => {
    return HttpResponse.json({ value: [] })
  }),
  http.all('https://login.microsoftonline.com/*', () => {
    return HttpResponse.json({ access_token: 'test-ms-token', expires_in: 3600 })
  }),
]
