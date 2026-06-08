import { http, HttpResponse } from 'msw'

export const lushaHandlers = [
  http.all('https://api.lusha.com/*', () => {
    return HttpResponse.json({ data: {}, error: null })
  }),
]
