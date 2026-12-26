import { createClient } from './client'

/** The one client the whole app uses. Screens that need a link or invitation token make their own. */
export const call = createClient({ baseUrl: '/api' })
