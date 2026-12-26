import type { SafetyCategory, SafetyThing } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newPerson } from '../support/circles'
import type { Someone } from '../support/circles'
import { asks } from '../support/gatherings'
import { wav } from '../support/made/wav'
import { sends } from '../support/media'
import { must } from '../support/people'
import {
  badPicture,
  casesOf,
  CHILD,
  decide,
  dispute,
  postOf,
  report,
  safeFamily,
  startAdmin,
  takeOrder,
  WAR,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { strangersTo } from '../support/strangers'
import type { Strangers } from '../support/strangers'
import { changeMemory, createMemory, put } from '../support/memories'
import { changePost, writes } from '../support/timelines'

/** SPEC 22.13 and "Copies": what an answer about one thing says about its pictures, here and elsewhere. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })
const [WELL, SEA] = ['flowers by the well', 'flowers by the sea']

let family: SafeFamily
let strangers: Strangers
let first: Someone
let second: Someone
beforeEach(async () => {
  family = await safeFamily({ safetyPersonDailyPaise: 1e6, safetyDailyLimitPaise: 1e7 })
  strangers = await strangersTo(family)
  first = await newPerson(family.world, 'Kavya')
  second = await newPerson(family.world, 'Kamala')
  family.world.change({ admins: [first.id, second.id] })
  for (const { call } of [first, second]) must(await startAdmin(call))
  await family.world.settle()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const settles = async () => {
  for (let once = 0; once < 3; once += 1) {
    await family.world.settle()
    await family.world.tick()
  }
  await family.world.settle()
}
const picture = (seen: string) =>
  sends(family.world, family.arjun.call, badPicture(seen), { contentType: 'image/jpeg' })
const changes = async (id: string, what: object) => {
  must(await changePost(family.arjun.call, id, what))
  await settles()
}
const isOpen = async (id: string) =>
  (await family.world.db.query(`select 1 from safety_check where thing_id = $1 and status = 'fine'`, [id])).rows
    .length > 0
const says = async (id: string, who: Someone, as: 'intimate' | 'child_sexual' | 'threats') => {
  must(await report(who.call, postOf(id), as))
  await settles()
}
const caseOf = async (admin: Someone, id: string, why: string) => {
  const { rows } = await family.world.db.query<{ id: string }>(
    'select id from admin_case where thing_id = $1 and why = $2 order by opened_at desc limit 1',
    [id, why],
  )
  await casesOf(admin.call)
  if (!rows[0]) throw new Error(`No case: ${why}`)
  return rows[0].id
}
const answers = async (id: string, why: string, says: 'open' | 'closed', admin = first) => {
  must(await decide(admin.call, await caseOf(admin, id, why), says))
  await settles()
}

/** Only a memory can change its pictures. */
const turnOf = (id: string) => ({ kind: 'turn', id }) as SafetyThing
const things = (ids: string[], text: string) => ({
  title: 'Holidays',
  text,
  happened: null,
  things: ids.map((id) => put('media', id)),
  circleIds: [family.circle.id],
})
const remembers = async (ids: string[]) => {
  const { id } = must(await createMemory(family.arjun.call, things(ids, 'One')))
  await settles()
  return id
}
const turnsInto = async (id: string, ids: string[], text: string) => {
  must(await changeMemory(family.arjun.call, id, things(ids, text)))
  await settles()
}
const tells = async (id: string, who: Someone, as: SafetyCategory) => {
  must(await report(who.call, { kind: 'memory', id }, as))
  await settles()
}

describe('one answer is for all that its author made of it', () => {
  /** Two child cases about one memory, whose picture was another one the first time. */
  const twice = async () => {
    const [well, sea] = [await picture(WELL), await picture(SEA)]
    const id = await remembers([well])
    await tells(id, family.appa, 'threats')
    await tells(id, family.meera, 'child_sexual')
    await turnsInto(id, [sea], 'Two')
    await tells(id, family.appa, 'child_sexual')
    return { id }
  }

  it('so a no also closes the picture that was there before, wherever it is', async () => {
    const { id } = await twice()
    const [before, now] = [await strangers.share(WELL), await strangers.share(SEA)]
    await settles()
    expect([await isOpen(before), await isOpen(now)]).toEqual([true, true])
    await answers(id, 'child', 'closed')
    expect(await isOpen(now)).toBe(false)
    expect(await isOpen(before)).toBe(false)
  })

  it('but a yes opens no older picture in the same memory', async () => {
    const { id } = await twice()
    await answers(id, 'child', 'open')
    expect(await isOpen(id)).toBe(true)
    // Taken out it is gone, so its author sends it once more.
    await turnsInto(id, [await picture(WELL)], 'Three')
    expect(await isOpen(id)).toBe(false)
  })
})

describe('a picture that an admin closed because of a child', () => {
  const closed = async () => {
    const id = await writes(family.arjun.call, 'One', [family.circle], { mediaIds: [await picture(WELL)] })
    await settles()
    await says(id, family.meera, 'child_sexual')
    await answers(id, 'child', 'closed')
    return id
  }

  it.each(['first', 'second'] as const)('stays closed after a yes of the %s admin to its author', async (who) => {
    const id = await writes(family.arjun.call, WAR, [family.circle], { mediaIds: [await picture(WELL)] })
    await settles()
    must(await dispute(family.arjun.call, postOf(id)))
    await changes(id, { text: `At the river ${CHILD}` })
    await answers(id, 'child', 'closed')
    await changes(id, { text: WAR })
    const admin = { first, second }[who]
    const answer = await decide(admin.call, await caseOf(admin, id, 'disputed'), 'open')
    expect(answer).toMatchObject({ error: 'not_found' })
    await settles()
    expect(await isOpen(id)).toBe(false)
    await changes(id, { text: 'Two' })
    await changes(id, { text: WAR })
    expect(await isOpen(id)).toBe(false)
  })

  it.each(['the same author', 'strangers'] as const)(
    'also as a copy from %s, whatever is said of that',
    async (who) => {
      const id = await closed()
      const copy =
        who === 'strangers'
          ? await strangers.share(WELL)
          : await writes(family.arjun.call, 'Again', [family.circle], { mediaIds: [await picture(WELL)] })
      await settles()
      expect(await isOpen(copy)).toBe(false)
      must(await dispute(who === 'strangers' ? strangers.lakshmi.call : family.arjun.call, postOf(copy)))
      await settles()
      const { rows } = await family.world.db.query<{ why: string }>('select why from admin_case where thing_id = $1', [
        copy,
      ])
      for (const { why } of rows) await answers(copy, why, 'open')
      expect(await isOpen(id)).toBe(false)
      expect(rows.some(({ why }) => why === 'child') || !(await isOpen(copy))).toBe(true)
    },
  )
})

it('a recording that an admin closed in one gathering stays closed in another, whatever is said of that one', async () => {
  const { world, arjun, appa, meera, circle } = family
  const tells = async (question: string) => {
    const { thread } = must(await asks(arjun.call, circle, appa, question))
    const audioId = await sends(world, appa.call, wav(5), { kind: 'voice', contentType: 'audio/wav' })
    const { id } = must(await appa.call('reply', { threadId: thread.id, said: { kind: 'audio', audioId } as never }))
    must(await arjun.call('confirmSpeaker', { turnId: id }))
    await settles()
    return id
  }
  const [one, other] = [await tells('Who sang?'), await tells('Who danced?')]
  expect([await isOpen(one), await isOpen(other)]).toEqual([true, true])
  must(await report(arjun.call, turnOf(other), 'intimate'))
  must(await report(meera.call, turnOf(one), 'child_sexual'))
  await settles()
  await answers(one, 'child', 'closed')
  await answers(other, 'reported', 'open', second)
  expect([await isOpen(one), await isOpen(other)]).toEqual([false, false])
})

it('what an order closed stays so, also as a copy, after a yes to a child case about newer words', async () => {
  const id = await writes(family.arjun.call, 'One', [family.circle], { mediaIds: [await picture(WELL)] })
  const theirs = await strangers.share(WELL)
  await settles()
  await says(id, family.meera, 'threats')
  must(await takeOrder(first.call, postOf(id)))
  await changes(id, { text: 'Two' })
  await says(id, family.meera, 'child_sexual')
  expect([await isOpen(id), await isOpen(theirs)]).toEqual([false, false])
  await answers(id, 'child', 'open')
  expect({ here: await isOpen(id), copy: await isOpen(theirs) }).toEqual({ here: false, copy: false })
})
