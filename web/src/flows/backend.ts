import { createClient } from '../api/client'
import type { Call, ClientOptions } from '../api/client'
import { createOverheard } from './overheard'

const BASE_URL = '/api'

export const overheard = createOverheard()
export const plainBackend: Call = createClient({ baseUrl: BASE_URL })
/** For every flow. The language of the screens hears in it who is here. */
export const backend = (secrets: Pick<ClientOptions, 'linkToken' | 'invitationToken'> = {}): Call =>
  overheard.listenIn(createClient({ baseUrl: BASE_URL, ...secrets }))
