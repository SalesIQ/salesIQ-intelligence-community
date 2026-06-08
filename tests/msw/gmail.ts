import { http, HttpResponse } from 'msw'

export const gmailHandlers = [
  http.all('https://gmail.googleapis.com/*', () => {
    return HttpResponse.json({})
  }),
  http.all('https://oauth2.googleapis.com/*', () => {
    return HttpResponse.json({ access_token: 'test-google-token', expires_in: 3600 })
  }),
]
