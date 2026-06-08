import { http, HttpResponse } from 'msw'

export const serperHandlers = [
  http.post('https://google.serper.dev/search', () => {
    return HttpResponse.json({ organic: [], peopleAlsoAsk: [], relatedSearches: [] })
  }),
]
