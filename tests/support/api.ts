import type { CircleId, PersonId, ThreadId, TurnId } from '@anvaya/shared'
import { vi } from 'vitest'
import { createAdminDoor } from '../../api/src/http/admin-door'
import { createApp } from '../../api/src/http/create-app'
import type { Handlers, Services } from '../../api/src/http/types'
import type { LinkCaller, MemberCaller } from '../../api/src/access/can'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const IDS = {
  arjun: id(1) as PersonId,
  appa: id(2) as PersonId,
  circle: id(3) as CircleId,
  thread: id(4) as ThreadId,
  turn: id(5) as TurnId,
}

/** What every address of the contract begins with. */
export const V1 = '/v1'
export const WEB_ORIGIN = 'https://anvaya.test'
export const asArjun: MemberCaller = { kind: 'member', personId: IDS.arjun }
export const asAppaWithLink: LinkCaller = {
  kind: 'link',
  linkId: 'link-1',
  personId: IDS.appa,
  threadId: IDS.thread,
  used: false,
}

/** Arjun as one of the two admins, already in, through the real door. */
export const asAnAdmin = () => ({
  identify: () => Promise.resolve(asArjun),
  can: vi.fn(() => Promise.resolve(false)),
  admins: createAdminDoor({
    identity: { identify: () => Promise.resolve(asArjun) },
    sessions: { who: () => Promise.resolve(asArjun.personId), isNamed: (id) => id === asArjun.personId },
  }),
})

/** The real router with chosen handlers. Allows nobody unless the test says so. */
export function testApp(handlers: Handlers = {}, services: Partial<Services> = {}) {
  const reported: unknown[] = []
  const app = createApp(handlers, {
    webOrigin: WEB_ORIGIN,
    identify: () => Promise.resolve({ kind: 'stranger' }),
    can: () => Promise.resolve(false),
    report: (error) => reported.push(error),
    ...services,
  })
  const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    app.request(V1 + path, {
      method,
      headers: {
        origin: WEB_ORIGIN,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  return { app, send, reported }
}
