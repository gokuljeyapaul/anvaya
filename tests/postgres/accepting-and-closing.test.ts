import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { membersOf, newPerson, PASSWORD, startAlone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { linkToPlace } from '../support/confirming'
import { accepts } from '../support/invitations'
import { writeTo } from '../support/letters'
import { must } from '../support/people'
import { realDatabase, transaction } from './support/database'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'

const database = realDatabase()
let outside: Outside

beforeEach(async () => {
  await database().pool.query('truncate person, circle cascade')
  outside = createOutside(database())
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

/** Accepting has begun and waits for the circle when the account closes. */
it.each(['a new place', 'the place of somebody who was here'])(
  'accepting %s after the account closed is refused, and nobody without a name comes in',
  async (what) => {
    const server = outside.startServer({ sendsEmail: false })
    const arjun = await newPerson(server, 'Arjun')
    const teller = { name: 'Kamala', callName: 'Paati', language: 'ta-IN' } as const
    const circle = must(
      await arjun.call('startCircle', { name: 'Raman family', ...(what !== 'a new place' && { teller }) }),
    )
    const before = await membersOf(arjun.call, circle)
    const kamala = await newPerson(server, 'Kamala')
    // He keeps what he wrote to her elsewhere, so a row without a name stays behind.
    const cousins = must(await startAlone(arjun.call, 'Cousins'))
    const add = `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`
    await database().pool.query(add, [cousins.id, kamala.id])
    must(await writeTo(arjun.call, cousins, kamala, 'The mangoes came.'))
    const waiting = before.find(({ joined }) => !joined)
    const token = waiting ? await linkToPlace(arjun.call, circle, waiting.id) : await linkToNewPlace()

    async function linkToNewPlace(): Promise<string> {
      const invited = must(await arjun.call('invite', { circleId: circle.id, who: { kind: 'new', ...teller } }))
      return invited.linkUrl?.split('#')[1] ?? ''
    }

    const { pool, heldUp } = database()
    const accepting: Promise<Result<unknown>>[] = []
    await transaction(pool, async (tx) => {
      await tx.query('select 1 from circle where id = $1 for update', [circle.id])
      accepting.push(accepts(kamala.call, token))
      await heldUp(1)
      must(await closeAccount(kamala.call, { password: PASSWORD }))
    }).finally(() => Promise.allSettled(accepting))

    expect(await Promise.all(accepting)).toEqual([{ ok: false, error: 'sign_in_required' }])
    expect(await membersOf(arjun.call, circle)).toEqual(before)
    // Nobody used it up, so somebody else still can.
    const { rows } = await pool.query('select 1 from invitation where joined_at is not null')
    expect(rows).toEqual([])
  },
)
