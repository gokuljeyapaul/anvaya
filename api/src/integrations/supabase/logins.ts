import { createService } from './service'
import type { AskSupabase, SupabaseNeeds } from './service'

export interface Login {
  id: string
  email: string
}

const NOBODY = ['user_not_found']
const TAKEN = ['email_exists', 'user_already_exists']
const PAGE = 1000

export const createSupabaseLogins = (needs: SupabaseNeeds) => createLogins(createService(needs))

/** The logins Supabase keeps for us. It only checks passwords, and never writes to anybody. */
export function createLogins(ask: AskSupabase) {
  const at = (loginId: string) => `/admin/users/${encodeURIComponent(loginId)}`
  const remove = async (loginId: string) => {
    await ask('DELETE', at(loginId), undefined, NOBODY)
  }
  const listed = async (page: number): Promise<unknown[]> => {
    const at = `/admin/users?page=${String(page)}&per_page=${String(PAGE)}`
    const { users } = (await ask('GET', at)) as { users?: unknown }
    if (!Array.isArray(users)) throw new Error('Supabase gave no list of logins')
    return users
  }

  return {
    remove,
    /** Null when the email is taken. */
    add: async (email: string, password: string) =>
      loginIn(await ask('POST', '/admin/users', { email, password, email_confirm: true }, TAKEN)),
    /** For someone who has a number of ours already. False when the email is taken. */
    addTo: async (id: string, email: string, password: string) =>
      loginIn(await ask('POST', '/admin/users', { id, email, password, email_confirm: true }, TAKEN)) !== null,
    find: async (loginId: string) => loginIn(await ask('GET', at(loginId), undefined, NOBODY)),
    /** Its list of logins can't be searched by email. This can, and we never use the link it makes. */
    findByEmail: async (email: string) =>
      loginIn(await ask('POST', '/admin/generate_link', { type: 'recovery', email }, NOBODY)),
    /** Null when the email and password don't match. */
    async check(email: string, password: string, address?: string) {
      const wrong = ['invalid_credentials']
      const answer = await ask('POST', '/token?grant_type=password', { email, password }, wrong, address)
      return answer === null ? null : loginIn((answer as { user?: unknown }).user ?? {})
    },
    /** Gives back their email. Null when the login has gone. */
    setPassword: async (loginId: string, password: string) =>
      loginIn(await ask('PUT', at(loginId), { password }, NOBODY))?.email ?? null,
    async count() {
      let count = 0
      for (let page = 1; ; page += 1) {
        const { length } = await listed(page)
        if (length === 0) return count
        count += length
      }
    },
    async removeAll() {
      const firstPage = async () => (await listed(1)).map(loginIn)
      for (let logins = await firstPage(); logins.length > 0; logins = await firstPage()) {
        for (const login of logins) if (login) await remove(login.id)
      }
    },
  }
}

function loginIn(answer: unknown): Login | null {
  if (answer === null) return null
  const { id, email } = answer as Partial<Record<keyof Login, unknown>>
  if (typeof id !== 'string' || typeof email !== 'string') throw new Error('Supabase gave no login')
  return { id, email }
}
