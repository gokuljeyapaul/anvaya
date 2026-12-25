import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Circle, PersonId } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import type { Someone } from '../support/circles'
import { has, removeLetter, writeTo } from '../support/letters'
import { appaIn, arjunStartsACircle, must } from '../support/people'
import { realDatabase, transaction } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'
import { accepts } from '../support/invitations'

const database = realDatabase()

describe('two people and one letter at the same moment', () => {
  let outside: Outside
  let server: Server
  let arjun: Call
  let circle: Circle
  let meera: Someone

  beforeEach(async () => {
    await database().pool.query('truncate person, circle cascade')
    outside = createOutside(database())
    server = outside.startServer()
    ;({ arjun, circle } = await arjunStartsACircle(server))
    meera = await newPerson(server, 'Meera')
  })
  afterEach(async () => {
    await outside.settle()
    expect(outside.problems).toEqual([])
  })

  /** Keeps these rows until each of them waits in line, in this order, and then lets go. */
  async function inLine(hold: string, id: string, ...changes: (() => Promise<unknown>)[]): Promise<void> {
    const { pool, heldUp } = database()
    const under: Promise<unknown>[] = []
    await transaction(pool, async (tx) => {
      await tx.query(hold, [id])
      for (const change of changes) {
        under.push(change())
        await heldUp(under.length)
      }
    }).finally(() => Promise.allSettled(under))
    await Promise.all(under)
  }

  async function invitesMeeraAs(personId: PersonId): Promise<string> {
    const who = { kind: 'already_here', personId } as const
    must(await arjun('invite', { circleId: circle.id, email: 'meera@example.com', who }))
    await server.settle()
    return outside.email.sent.at(-1)?.text.match(/\/join#([\w-]+)/)?.[1] ?? ''
  }

  it.each(['writing', 'joining'] as const)(
    'Appa turns out to be Meera while Arjun writes to him, %s first: the letter is refused or hers',
    async (first) => {
      const appa = { id: appaIn(circle) }
      const token = await invitesMeeraAs(appa.id)

      let sent: Awaited<ReturnType<typeof writeTo>> | undefined
      const write = async () => (sent = await writeTo(arjun, circle, appa, 'The mangoes came'))
      const join = async () => must(await accepts(meera.call, token))
      const order = first === 'writing' ? [write, join] : [join, write]
      await inLine('select 1 from circle_member where person_id = $1 for update', appa.id, ...order)

      if (first === 'writing') must(sent ?? { ok: false, error: 'offline' })
      else expect(sent).toMatchObject({ ok: false })
      expect((await has(meera.call)).letters).toEqual(sent?.ok ? ['The mangoes came'] : [])
    },
  )

  it('both removing it: nothing of it is left', async () => {
    await database().pool.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      circle.id,
      meera.id,
    ])
    const { id } = must(await writeTo(arjun, circle, meera, 'The mangoes came'))
    const removing = [arjun, meera.call].map((call) => async () => must(await removeLetter(call, id)))
    await inLine('select 1 from letter where id = $1 for update', id, ...removing)
    for (const table of ['letter', 'letter_delivery']) {
      expect((await database().pool.query(`select 1 from ${table}`)).rows, table).toEqual([])
    }
  })
})
