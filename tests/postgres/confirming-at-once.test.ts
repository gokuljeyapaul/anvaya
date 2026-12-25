import type { Circle, PersonId } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson, PASSWORD } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeCircle } from '../support/closing'
import { memberSeenBy, saysIsThem } from '../support/confirming'
import { goingTo, seeLetter, takeBack, writeTo } from '../support/letters'
import { appaIn, FAMILY, must } from '../support/people'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'
import { endsAlone, stoppable } from './support/stopping'
import { joins } from '../support/invitations'

const database = realDatabase()
const ROUNDS = 8

let outside: Outside
let port: ReturnType<typeof stoppable>
let server: Server
let arjun: Call
let meera: Someone

beforeEach(async () => {
  await database().pool.query('truncate person, circle cascade')
  port = stoppable(database().port)
  outside = createOutside({ port })
  server = outside.startServer()
  arjun = (await newPerson(server, 'Arjun')).call
  meera = await newPerson(server, 'Meera')
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

/** Another circle each time, with a letter from Meera to an Appa who has just joined. */
async function appaJoinsWithALetter(round: number) {
  const circle = must(await arjun('startCircle', FAMILY))
  const add = `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`
  await database().pool.query(add, [circle.id, meera.id])
  const { id: letterId } = must(await writeTo(meera.call, circle, { id: appaIn(circle) }, 'He must not know.'))
  return { circle, letterId, appa: await comesIn(circle, appaIn(circle), `appa-${String(round)}@example.com`) }
}

async function comesIn(circle: Circle, personId: PersonId, email: string): Promise<Someone> {
  const call = server.browser()
  must(await arjun('invite', { circleId: circle.id, email, who: { kind: 'already_here', personId } }))
  await server.settle()
  const token = /\/join#([\w-]+)/.exec(outside.email.sent.findLast(({ to }) => to === email)?.text ?? '')?.[1] ?? ''
  return { call, id: must(await joins(call, token, { password: PASSWORD })).id }
}

it('Meera says yes while the circle closes: either he has her letter, or it was never delivered', async () => {
  for (let round = 0; round < ROUNDS; round += 1) {
    const { circle, letterId, appa } = await appaJoinsWithALetter(round)
    const [said] = await Promise.all([
      saysIsThem(meera.call, circle, appa.id, true),
      closeCircle(arjun, circle, circle.name, { password: PASSWORD }).then(must),
    ])
    expect(await seeLetter(appa.call, letterId)).toMatchObject({ ok: said.ok })
    expect(Object.values(await goingTo(meera.call, letterId))).toEqual([said.ok ? 'landed' : 'not_delivered'])
  }
}, 30_000)

it('Meera presses yes and no at once: one of them counts, everywhere', async () => {
  const { circle, letterId, appa } = await appaJoinsWithALetter(0)
  for (let round = 0; round < ROUNDS; round += 1) {
    const answers = [true, false, true, false].map((isThem) => saysIsThem(meera.call, circle, appa.id, isThem))
    for (const answer of await Promise.all(answers)) must(answer)
    const seen = await memberSeenBy(meera.call, circle, appa.id)
    expect(['yes', 'no']).toContain(seen?.confirmed)
    expect(await seeLetter(appa.call, letterId)).toMatchObject({ ok: seen?.confirmed === 'yes' })
  }
}, 30_000)

/** SPEC 14.3. Wherever the two meet, what she is told about her letter is what became of it. */
it('Meera takes a letter back while she says yes: either it is gone, or he has it', async () => {
  for (let after = 1, isDone = false; !isDone; after += 1) {
    const { circle, letterId, appa } = await appaJoinsWithALetter(after)
    const { at, goOn, ends } = await port.stop(() => takeBack(meera.call, letterId), { after, onlyHolding: false })
    const yes = saysIsThem(meera.call, circle, appa.id, true)
    await endsAlone(database(), yes)
    goOn()
    const [back, said] = await Promise.all([ends, yes])
    must(said)
    if (!back.ok) expect(back.error).toBe('letter_landed')
    expect(await seeLetter(appa.call, letterId)).toMatchObject({ ok: !back.ok })
    isDone = at === null
  }
}, 60_000)
