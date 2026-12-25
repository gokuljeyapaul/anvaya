import type { Access, PersonId } from '@anvaya/shared'
import type { Admins } from '../core/admins'
import type { Identity } from '../identity'
import { AppError } from './app-error'
import { adminTokenFrom, sessionTokenFrom } from './session'

export type AdminDoor = ReturnType<typeof createAdminDoor>

/** For everybody else there is nothing behind it, and not even a door. So this comes before anything else is looked at. */
export function createAdminDoor({
  identity,
  sessions,
}: {
  identity: Pick<Identity, 'identify'>
  sessions: Pick<Admins['sessions'], 'who' | 'isNamed'>
}) {
  const inside = (request: Request) => sessions.who(adminTokenFrom(request), sessionTokenFrom(request))

  async function outside(request: Request): Promise<PersonId | null> {
    const caller = await identity.identify(sessionTokenFrom(request))
    return caller.kind === 'member' && sessions.isNamed(caller.personId) ? caller.personId : null
  }

  return {
    /** Whoever may know that this address is there. */
    mayKnow: async (request: Request): Promise<boolean> =>
      ((await inside(request)) ?? (await outside(request))) !== null,

    /** Null for a request that isn't for admins. */
    async enter(request: Request, { who }: Access): Promise<{ adminId: PersonId } | null> {
      if (who !== 'admin' && who !== 'admin_to_be') return null
      const adminId = await (who === 'admin' ? inside : outside)(request)
      if (adminId === null) throw new AppError('not_found')
      return { adminId }
    },
  }
}
