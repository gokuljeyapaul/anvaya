import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PASSWORD } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { allowsAi, asksHer, household, readyToSend, startHelper, talksToHelper, waitingIn } from '../support/helper'
import type { Household, Reply, Talk } from '../support/helper'
import { daysPass, everything } from '../support/housekeeping'
import { has, letterWorld } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { must } from '../support/people'
import { askFor, seeReading, seeTales } from '../support/readings'

vi.setConfig({ testTimeout: 30_000 })
const SHARE = 3
/** Eleven in the morning in India. */
const MORNING = '2026-12-01T05:30:00Z'

let world: LetterWorld
let family: Household
const open = async (helperDailyMax?: number, start = MORNING) => {
  world = await letterWorld(start, helperDailyMax === undefined ? {} : { helperDailyMax })
  family = await household(world)
}
beforeEach(() => open(SHARE))

const talk = (who = family.paati) => talksToHelper(world, who.call)
const saysTimes = async (talking: Talk, times: number) => {
  for (let i = 0; i < times; i += 1) await talking.says('Hmm')
}
const usesItUp = async (who = family.paati) => {
  const talking = await talk(who)
  await saysTimes(talking, SHARE)
  return talking
}
const dayPasses = async () => {
  world.clock.pass({ days: 1 })
  await daysPass(world, 1)
}
const spent = async () => {
  const { rows } = await world.db.query<{ paise: number }>('select coalesce(sum(paise), 0)::int as paise from spending')
  return rows[0]?.paise ?? 0
}
/** She said one more, and it was neither heard nor thought about. */
async function isToldKindly(talking: Talk): Promise<Reply> {
  const heard = world.helper.heard.length
  const understood = world.helper.understood.length
  const reply = await talking.says('Any new messages?')
  expect(world.helper.heard, 'what was listened to').toHaveLength(heard)
  expect(world.helper.understood, 'what was thought about').toHaveLength(understood)
  world.helper.words.length = 0
  return reply
}

describe('her share of the day', () => {
  it('is 40 things said, when nothing else is set', async () => {
    await open()
    const talking = await talk()
    await saysTimes(talking, 40)
    expect(world.helper.heard).toHaveLength(40)
    await isToldKindly(talking)
  })

  it('leaves the family most of the money', async () => {
    await open()
    await saysTimes(await talk(), 40)
    expect(await spent()).toBeLessThan(7500 / 2)
  })

  it('is hers, on every phone, whatever she ends or takes back', async () => {
    const talking = await usesItUp()
    await isToldKindly(talking)
    const otherPhone = world.browser()
    must(await otherPhone('signIn', { email: 'kamala@example.com', password: PASSWORD }))
    await isToldKindly(await talksToHelper(world, otherPhone))
    await allowsAi(family.paati.call, false)
    await allowsAi(family.paati.call)
    await isToldKindly(await talk())
  })
})

describe('when it is used up', () => {
  it('the helper says so aloud, and that tomorrow is another day', async () => {
    const reply = await isToldKindly(await usesItUp())
    expect(reply).toMatchObject({ wants: 'nothing', pending: null, open: null, news: [], choices: [] })
    expect(reply.says).toMatch(/tomorrow/i)
    expect(reply.says).not.toMatch(/limit|budget|credit|money|paise|rupee|₹|error/i)
    expect(reply.speech).not.toBeNull()
  })

  it('it says so in Tamil to somebody who speaks Tamil', async () => {
    await world.db.query(`update person set language = 'ta-IN' where id = $1`, [family.paati.id])
    expect((await isToldKindly(await usesItUp())).says).toMatch(/நாளை/u)
  })

  it('it is no fault, and what she said is not kept', async () => {
    const talking = await usesItUp()
    const files = [...world.files.stored]
    await isToldKindly(talking)
    await world.settle()
    expect([...world.files.stored].toSorted()).toEqual(files.toSorted())
    expect(world.problems).toEqual([])
  })

  it('trying again and again costs nothing more', async () => {
    const talking = await usesItUp()
    await isToldKindly(talking)
    const before = await spent()
    for (let i = 0; i < 5; i += 1) await isToldKindly(talking)
    expect(await spent()).toBe(before)
  })

  it('what she began with her last words can be finished with taps', async () => {
    const talking = await talk()
    await saysTimes(talking, SHARE - 1)
    const ready = await readyToSend(world, talking)
    must(await talking.tell({ kind: 'tap', pendingId: waitingIn(ready), yes: true }))
    expect((await has(family.arjun.call)).letters).toHaveLength(1)
  })

  it('a message that waits is not sent by voice, still waits, and goes with a tap', async () => {
    const talking = await talk()
    await saysTimes(talking, SHARE - 1)
    const pendingId = waitingIn(await readyToSend(world, talking))
    const heard = world.helper.heard.length
    const reply = await talking.says('Yes')
    expect(world.helper.heard).toHaveLength(heard)
    expect(reply).toMatchObject({ wants: 'yes', pending: { id: pendingId, to: 'Arjun' } })
    expect(reply.says).toMatch(/tomorrow/i)
    expect((await has(family.arjun.call)).letters).toEqual([])
    must(await talking.tell({ kind: 'tap', pendingId, yes: true }))
    expect((await has(family.arjun.call)).letters).toHaveLength(1)
  })

  it('every other AI job still works for her', async () => {
    await isToldKindly(await usesItUp())
    const taleId = must(await seeTales(family.paati.call)).items[0]?.id
    const { id } = must(await askFor(family.paati.call, family.circle, { what: { kind: 'tale', taleId } }))
    await world.settle()
    expect(must(await seeReading(family.paati.call, id)).status).toBe('ready')
  })
})

describe('the others in the family', () => {
  it('have their own share', async () => {
    await isToldKindly(await usesItUp())
    await allowsAi(family.arjun.call)
    await usesItUp(family.arjun)
    expect(world.helper.heard).toHaveLength(2 * SHARE)
  })

  it('are not told', async () => {
    await asksHer(family)
    await world.settle()
    const { call } = family.arjun
    const seen = async () => [
      must(await call('seeCircles', {})),
      must(await call('seeNews', {})),
      must(await call('seeCircle', { circleId: family.circle.id })),
      await has(call),
      world.email.sent.length,
    ]
    const before = await seen()
    await isToldKindly(await usesItUp())
    await world.settle()
    expect(await seen()).toEqual(before)
  })
})

describe('the next day', () => {
  it('she has a whole share again, and no more', async () => {
    await isToldKindly(await usesItUp())
    await dayPasses()
    await isToldKindly(await usesItUp())
    expect(world.helper.heard).toHaveLength(2 * SHARE)
  })

  // The money of the day begins again then, too.
  it.each([
    ['is at midnight in India', '2026-12-01T18:15:00Z', true],
    ['is not at midnight in London', '2026-12-01T23:45:00Z', false],
  ])('%s', async (_when, start, isNextDay) => {
    await open(SHARE, start)
    await isToldKindly(await usesItUp())
    world.clock.pass({ minutes: 30 })
    if (isNextDay) await usesItUp()
    else await isToldKindly(await talk())
    expect(world.helper.heard).toHaveLength(isNextDay ? 2 * SHARE : SHARE)
  })
})

describe('how much she talked', () => {
  const tablesAbout = async ({ id }: Someone) =>
    Object.entries(await everything(world))
      .filter(([, rows]) => rows.some((row) => row.includes(id)))
      .map(([table]) => table)

  it('is not kept after the next day', async () => {
    // Nor is what checking her name cost.
    const before = (await tablesAbout(family.paati)).filter((table) => table !== 'safety_spending')
    await isToldKindly(await usesItUp())
    await dayPasses()
    await world.tick()
    await world.cleanUp()
    expect(await tablesAbout(family.paati)).toEqual(before)
  })

  it('goes with her account', async () => {
    await isToldKindly(await usesItUp())
    for (const { call } of [family.paati, family.meera]) must(await closeAccount(call, { password: PASSWORD }))
    await world.settle()
    // Meera never talked to the helper.
    expect(await tablesAbout(family.paati)).toEqual(await tablesAbout(family.meera))
  })
})

describe('opening the helper', () => {
  it('uses up nothing of her share', async () => {
    for (let i = 0; i <= SHARE; i += 1) must(await startHelper(family.paati.call))
    await usesItUp()
    expect(world.helper.heard).toHaveLength(SHARE)
  })

  // Its hello is read aloud, which costs money too.
  it('again and again stops costing anything', async () => {
    for (let i = 0; i < SHARE; i += 1) must(await startHelper(family.paati.call))
    const before = await spent()
    for (let i = 0; i < 5; i += 1) expect(must(await startHelper(family.paati.call)).says).not.toBe('')
    expect(await spent()).toBe(before)
  })
})
