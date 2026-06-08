import { http, HttpResponse } from 'msw'

export const pipedriveHandlers = [
  http.all('https://*.pipedrive.com/api/v1/*', () => {
    return HttpResponse.json({ success: true, data: null })
  }),
]
