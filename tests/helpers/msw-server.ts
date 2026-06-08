import { setupServer } from 'msw/node'
import { anthropicHandlers } from '../msw/anthropic'
import { unipileHandlers } from '../msw/unipile'
import { pipedriveHandlers } from '../msw/pipedrive'
import { lushaHandlers } from '../msw/lusha'
import { dropcontactHandlers } from '../msw/dropcontact'
import { microsoftGraphHandlers } from '../msw/microsoft-graph'
import { gmailHandlers } from '../msw/gmail'
import { serperHandlers } from '../msw/serper'

export const mswServer = setupServer(
  ...anthropicHandlers,
  ...unipileHandlers,
  ...pipedriveHandlers,
  ...lushaHandlers,
  ...dropcontactHandlers,
  ...microsoftGraphHandlers,
  ...gmailHandlers,
  ...serperHandlers,
)
