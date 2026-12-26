import { createClient } from '../api/client'
import type { Call, ClientOptions } from '../api/client'
import { createChildsPhone } from './childs-phone'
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
