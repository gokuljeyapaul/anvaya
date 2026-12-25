import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Circle } from '@anvaya/shared'
import type { Call, Result } from '../../web/src/api/client'
import { leaveCircle, newPerson, PASSWORD, removeMember, setRole, startAlone } from '../support/circles'
import type { Role, Someone } from '../support/circles'
import { must } from '../support/people'
import { realDatabase, transaction } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'
import { joins, seesInvitation } from '../support/invitations'

const database = realDatabase()
const REFUSED = (error: string) => ({ ok: false, error })

/** PGlite runs one transaction at a time, so only a real Postgres can show two people changing a circle at once. */
describe('two changes to a circle at the same moment', () => {
  let outside: Outside
  let server: Server
  let circle: Circle
  let arjun: Someone
  let meera: Someone

  beforeEach(async () => {
    outside = createOutside(database())
    server = outside.startServer({ circlePeopleMax: 4, circleCoreMax: 2 })
    arjun = await someone('Arjun')
    circle = must(await startAlone(arjun.call, 'Raman family'))
    meera = await joined('Meera', 'core')
  })
  afterEach(async () => {
    await outside.settle()
    expect(outside.problems).toEqual([])
  })

  const someone = (name: string) => newPerson(server, `${name}-${crypto.randomUUID().slice(0, 8)}`)
  async function joined(name: string, role: Role = 'member'): Promise<Someone> {
    const person = await someone(name)
    await database().pool.query('insert into circle_member (circle_id, person_id, role) values ($1, $2, $3)', [
      circle.id,
      person.id,
      role,
    ])
    return person
  }
  async function count(role = '%'): Promise<number> {
    const { rows } = await database().pool.query(
      'select 1 from circle_member where circle_id = $1 and removed_at is null and role like $2',
      [circle.id, role],
    )
    return rows.length
  }

  /** Holds the circle until every one of them is waiting in line, and then lets go. */
  async function together<T>(...changes: (() => Promise<Result<T>>)[]): Promise<Result<T>[]> {
    const { pool, heldUp } = database()
    const under: Promise<Result<T>>[] = []
    await transaction(pool, async (tx) => {
      await tx.query('select 1 from circle where id = $1 for no key update', [circle.id])
      for (const change of changes) {
        under.push(change())
        await heldUp(under.length)
      }
    }).finally(() => Promise.allSettled(under))
    return Promise.all(under)
  }
  const failures = (results: Result<unknown>[]) => results.filter(({ ok }) => !ok)

  it('two core members leaving: the last one stays', async () => {
    const results = await together(
      () => leaveCircle(arjun.call, circle),
      () => leaveCircle(meera.call, circle),
    )
    expect(failures(results)).toEqual([REFUSED('last_core_member')])
    expect(await count('core')).toBe(1)
  })

  it('one stepping down while the other leaves: someone still runs it', async () => {
    const results = await together<unknown>(
      () => setRole(arjun.call, circle, arjun.id, 'member'),
      () => leaveCircle(meera.call, circle),
    )
    expect(failures(results)).toEqual([REFUSED('last_core_member')])
    expect(await count('core')).toBe(1)
  })

  it('each taking away the role of the other: only the first can', async () => {
    const results = await together<unknown>(
      () => removeMember(arjun.call, circle, meera.id),
      () => setRole(meera.call, circle, arjun.id, 'member'),
    )
    expect(failures(results)).toEqual([REFUSED('not_found')])
    expect(await count('core')).toBe(1)
  })

  it('two new core members when there is room for one', async () => {
    must(await setRole(arjun.call, circle, meera.id, 'member'))
    const kavya = await joined('Kavya')
    const results = await together(
      () => setRole(arjun.call, circle, meera.id, 'core'),
      () => setRole(arjun.call, circle, kavya.id, 'core'),
    )
    expect(failures(results)).toEqual([REFUSED('core_full')])
    expect(await count('core')).toBe(2)
  })

  it('three people joining when there is room for one, and the others can still sign up', async () => {
    await joined('Kavya')
    const emails = ['p', 'q', 'r'].map((name) => `${name}-${crypto.randomUUID()}@example.com`)
    const who = { kind: 'new', name: 'Diya', callName: 'Diya', language: 'en-IN' } as const
    const tokens: string[] = []
    for (const email of emails) tokens.push(await invited(arjun, email, who))

    const results = await together(
      ...tokens.map((token) => () => joins(server.browser(), token, { password: PASSWORD })),
    )
    expect(failures(results)).toEqual([REFUSED('circle_full'), REFUSED('circle_full')])
    expect(await count()).toBe(4)
    for (const email of emails.filter((_, i) => !results[i]?.ok)) {
      must(await server.browser()('signUp', { name: 'Diya', email, password: PASSWORD, language: 'en-IN' }))
    }
  })

  describe.each(['by email', 'as a link'] as const)('someone inviting %s while they lose the right to', (how) => {
    it.each(['invites first', 'loses the role first'])('no door stays open when Meera %s', async (first) => {
      const isFirst = first === 'invites first'
      const email = `diya-${crypto.randomUUID()}@example.com`
      const who = { kind: 'new', name: 'Diya', callName: 'Diya', language: 'en-IN' } as const
      const inviter = how === 'by email' ? meera.call : await withoutEmail(meera)
      const links: (string | null)[] = []
      const invite = async () => {
        const invited = await inviter('invite', { circleId: circle.id, email, who })
        if (invited.ok) links.push(invited.data.linkUrl)
        return invited
      }
      const stepDown = () => setRole(arjun.call, circle, meera.id, 'member')
      const results = await together<unknown>(...(isFirst ? [invite, stepDown] : [stepDown, invite]))
      expect(results).toMatchObject(isFirst ? [{ ok: true }, { ok: true }] : [{ ok: true }, REFUSED('not_found')])
      await server.settle()

      // An invitation that has ended may still have been sent, or not. A link given by hand always was.
      const tokens = [...links.map((link) => tokenIn(link ?? '')), tokenFor(email)].filter((token) => token !== null)
      if (!isFirst) expect(tokens).toEqual([])
      else if (how === 'as a link') expect(tokens).toHaveLength(1)
      for (const token of tokens) {
        expect(await seesInvitation(server.browser(), token)).toEqual(REFUSED('link_unusable'))
        expect(await joins(server.browser(), token, { password: PASSWORD })).toEqual(REFUSED('link_unusable'))
      }
      const { rows } = await database().pool.query(
        'select expires_at > now() as open from invitation where email = $1',
        [email],
      )
      expect(rows).toEqual(isFirst ? [{ open: false }] : [])
    })
  })

  /** The same person, where Anvaya sends no email and shows the link instead. */
  async function withoutEmail({ call }: Someone): Promise<Call> {
    const { name } = must(await call('seeProfile', {}))
    const other = outside.startServer({ sendsEmail: false }).browser()
    must(await other('signIn', { email: `${name.toLowerCase()}@example.com`, password: PASSWORD }))
    return other
  }
  async function invited(
    { call }: Someone,
    email: string,
    who: { kind: 'new'; name: string; callName: string; language: 'en-IN' },
  ) {
    must(await call('invite', { circleId: circle.id, email, who }))
    await server.settle()
    return tokenFor(email) ?? ''
  }
  function tokenFor(email: string): string | null {
    return tokenIn(outside.email.sent.findLast(({ to }) => to === email)?.text ?? '')
  }
  function tokenIn(text: string): string | null {
    return /\/join#([\w-]+)/.exec(text)?.[1] ?? null
  }
})
