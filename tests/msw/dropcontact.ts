import { http, HttpResponse } from 'msw'

export const dropcontactHandlers = [
  http.all('https://api.dropcontact.io/*', () => {
    return HttpResponse.json({ success: true, data: [] })
  }),
]
