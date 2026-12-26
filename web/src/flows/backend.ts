import { createClient } from '../api/client'
import type { Call, ClientOptions } from '../api/client'
import { createTruePage } from '../changes/true-page'
import { createChildsPhone } from './childs-phone'
import { createKeptTyping } from './kept-typing'
import { createOverheard } from './overheard'

const BASE_URL = '/api'

export const overheard = createOverheard()
/** Whether a child holds this phone. */
export const childsPhone = createChildsPhone({
  getItem: (name) => localStorage.getItem(name),
  setItem: (name, value) => {
    localStorage.setItem(name, value)
  },
  removeItem: (name) => {
    localStorage.removeItem(name)
  },
})
export const plainBackend: Call = createClient({ baseUrl: BASE_URL })
/** For every flow. The language of the screens hears in it who is here. */
export const backend = (secrets: Pick<ClientOptions, 'linkToken' | 'invitationToken'> = {}): Call =>
  childsPhone.listenIn(overheard.listenIn(createClient({ baseUrl: BASE_URL, ...secrets })))
/** For what needs no secret of a link. */
export const call = backend()
/** One for the whole page, however many flows are open. */
export const truePage = createTruePage({ call, overheard, childsPhone })
overheard.watchSeen(truePage.seen)
/** From the beginning, or it wouldn't know whose it is. */
export const keptTyping = createKeptTyping({ address: () => window.location.pathname, overheard })
