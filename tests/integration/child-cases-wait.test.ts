import type { SafetyThing } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { watches } from '../support/calm'
import { send } from '../support/circles'
import type { Someone } from '../support/circles'
import { jpeg } from '../support/made/jpeg'
import { wav } from '../support/made/wav'
import { sends } from '../support/media'
import { must } from '../support/people'
import {
  casesOf,
  badPicture,
  CHILD,
  decide,
  takeOrder,
  dispute,
  onlyCase,
  openAgain,
  postOf,
  report,
  safeFamily,
  shutDown,
  takeBackReport,
  twoAdmins,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { changePost, seePost, sharePost, writes } from '../support/timelines'

/** SPEC 22.12: while a child case about something waits for an admin, nothing else opens it, whatever it says now. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

let family: SafeFamily
let admin: Someone
beforeEach(async () => {
  family = await safeFamily()
  ;({ first: admin } = await twoAdmins(family.world))
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const looksAt = (caseId: string) =>
  send<{ words: string; earlier: object[] }>(admin.call, 'lookAtCase', { caseId, mayShowAChild: true })
const settles = async () => {
  await family.world.settle()
  await family.world.tick()
  await family.world.settle()
}
/** Also for whoever reported it. */
const isOpen = async (id: string) =>
  (await family.world.db.query(`select 1 from safety_check where post_id = $1 and status = 'fine'`, [id])).rows.length >
  0
const othersSee = async (id: string) => (await seePost(family.meera.call, id)).ok
const childCases = async () => (await casesOf(admin.call)).filter(({ why }) => why === 'child')
const changes = async (id: string, text: string) => {
  must(await changePost(family.arjun.call, id, { text }))
  await settles()
}
/** What a look found, and what its author made of it since. */
const foundAndChanged = async () => {
  const id = await writes(family.arjun.call, `At the river ${CHILD}`, [family.circle])
  await settles()
  await changes(id, 'Mangoes')
  return id
}

describe('what a look found', () => {
  it.each(['open', 'closed'] as const)('its author changes it, and it waits until an admin says %s', async (says) => {
    const id = await foundAndChanged()
    expect(await othersSee(id)).toBe(false)
    expect(must(await seePost(family.arjun.call, id))).toMatchObject({ check: { status: 'held', about: null } })
    must(await decide(admin.call, (await onlyCase(admin.call)).id, says))
    await settles()
    // The new words are nothing that anybody ever doubted.
    expect(await othersSee(id)).toBe(true)
  })

  it('nor does it open once an admin has let the new words through', async () => {
    const id = await foundAndChanged()
    must(await dispute(family.arjun.call, postOf(id)))
    const disputed = (await casesOf(admin.call)).find(({ why }) => why === 'disputed')
    must(await decide(admin.call, disputed?.id ?? '', 'open'))
    await settles()
    expect(await othersSee(id)).toBe(false)
    const [child] = await childCases()
    must(await decide(admin.call, child?.id ?? '', 'closed'))
    await settles()
    expect(await othersSee(id)).toBe(true)
  })

  it('nor once it was taken back and shared again', async () => {
    const { arjun, circle } = family
    const id = await foundAndChanged()
    must(await send(arjun.call, 'unsharePost', { postId: id, circleId: circle.id }))
    must(await sharePost(arjun.call, id, circle))
    await settles()
    expect(await othersSee(id)).toBe(false)
  })
})

it('a name that two people reported stays away when the one who said something else takes that back', async () => {
  const { world, arjun, meera, appa } = family
  const what = { kind: 'person', id: arjun.id } as SafetyThing
  const nameNow = async () =>
    (await world.db.query<{ name: string }>('select name from person where id = $1', [arjun.id])).rows[0]?.name
  must(await report(appa.call, what, 'child_sexual'))
  const other = must(await report(meera.call, what))
  await settles()
  expect(await childCases()).toMatchObject([{ decision: 'waiting' }])
  expect(await nameNow()).toBe('?')
  must(await takeBackReport(meera.call, other.id))
  await settles()
  expect(await nameNow()).toBe('?')
  must(await decide(admin.call, (await onlyCase(admin.call)).id, 'open'))
  await settles()
  expect(await nameNow()).toBe('Arjun')
})

const FILES: Record<string, (() => Promise<string>)[]> = {
  'only words': [],
  'words beside a picture': [
    () => sends(family.world, family.arjun.call, badPicture('sea'), { contentType: 'image/jpeg' }),
  ],
  'words beside a recording': [
    () => sends(family.world, family.arjun.call, wav(5), { kind: 'voice', contentType: 'audio/wav' }),
  ],
}
describe.each(Object.keys(FILES))('SPEC 22.8, 22.13: %s', (files) => {
  // A file that was reported as intimate stays closed whatever is said beside it, so nobody could report it again.
  it.each(files === 'only words' ? (['threats', 'intimate'] as const) : (['threats'] as const))(
    'nothing that an admin says of the old ones opens the new ones, after %s',
    async (before) => {
      const { arjun, meera, appa, circle } = family
      const mediaIds = await Promise.all((FILES[files] ?? []).map((sendIt) => sendIt()))
      const id = await writes(arjun.call, 'First words', [circle], { mediaIds })
      await settles()
      must(await report(appa.call, postOf(id), before))
      await changes(id, 'Second words')
      const { id: reportId } = must(await report(meera.call, postOf(id), 'child_sexual'))
      const [second] = await childCases()
      if (!second) throw new Error('Expected a case')
      const look = must(await looksAt(second.id))
      expect(look).toMatchObject({ words: 'Second words', earlier: [] })
      must(await takeBackReport(meera.call, reportId))
      await changes(id, 'Third words')
      must(await report(appa.call, postOf(id), 'child_sexual'))
      await settles()

      // One case, about the newest, with what it said before.
      const [third, ...others] = await childCases()
      expect(others).toEqual([])
      expect(third?.id).not.toBe(second.id)
      expect(must(await looksAt(third?.id ?? ''))).toMatchObject({
        words: 'Third words',
        earlier: [{ words: 'Second words', files: mediaIds.map(() => ({})) }],
      })
      expect(await decide(admin.call, second.id, 'open')).toEqual({ ok: false, error: 'look_again' })
      await settles()
      expect(await isOpen(id)).toBe(false)

      must(await decide(admin.call, third?.id ?? '', 'open'))
      await settles()
      expect(await isOpen(id)).toBe(true)
      expect(await childCases()).toEqual([])
      // Nobody has let the older ones through.
      await changes(id, 'Second words')
      expect(await isOpen(id)).toBe(false)
      const kept = await family.world.db.query('select words from child_case where thing_id = $1 order by words', [id])
      expect(kept.rows).toEqual([{ words: 'Second words' }, { words: 'Third words' }])
    },
  )
})

it('words that were changed before anybody had looked at them close the new ones too, when a look suspects them', async () => {
  const { world, arjun, meera, circle } = family
  world.safety.broken.add('look')
  const id = await writes(arjun.call, `At the river ${CHILD}`, [circle])
  must(await changePost(arjun.call, id, { text: 'Mangoes' }))
  world.safety.broken.delete('look')
  // The new words are looked at first.
  await world.db.query(`update safety_check set next_try_at = now()`)
  await world.db.query(`update safety_left set next_try_at = now() + interval '1 hour'`)
  await settles()
  expect(await othersSee(id)).toBe(true)
  const hears = await watches(meera.call)
  await world.db.query(`update safety_left set next_try_at = now()`)
  await settles()
  expect(await childCases()).toMatchObject([{ decision: 'waiting' }])
  expect(await othersSee(id)).toBe(false)
  expect((await hears()).gone).toMatchObject([{ id }])
  must(await decide(admin.call, (await onlyCase(admin.call)).id, 'closed'))
  await settles()
  expect(await othersSee(id)).toBe(true)
})

it('a yes to other words answers nobody who reported the words before', async () => {
  const { arjun, meera, appa, circle } = family
  const id = await writes(arjun.call, 'The old words', [circle])
  for (const { call } of [meera, appa]) must(await report(call, postOf(id), 'threats'))
  must(await changePost(arjun.call, id, { text: `At the river ${CHILD}` }))
  await settles()
  must(await decide(admin.call, (await onlyCase(admin.call)).id, 'open'))
  await settles()
  expect(await isOpen(id)).toBe(true)
  must(await changePost(arjun.call, id, { text: 'The old words' }))
  await settles()
  expect(await isOpen(id)).toBe(false)
})

it('a picture that an admin closed because of a child stays closed after a yes to another case about the same post', async () => {
  const { world, arjun, meera, circle } = family
  const mediaId = await sends(world, arjun.call, jpeg(), { contentType: 'image/jpeg' })
  const id = await writes(arjun.call, 'By the well', [circle], { mediaIds: [mediaId] })
  must(await report(meera.call, postOf(id), 'intimate'))
  must(await changePost(arjun.call, id, { text: `At the river ${CHILD}` }))
  await settles()
  const [child] = await childCases()
  must(await changePost(arjun.call, id, { text: 'By the well' }))
  await settles()
  must(await decide(admin.call, child?.id ?? '', 'closed'))
  await settles()
  const other = (await casesOf(admin.call)).find(({ why }) => why === 'reported')
  must(await decide(admin.call, other?.id ?? '', 'open'))
  await settles()
  expect(await isOpen(id)).toBe(false)
  // Only the answer about the child can be taken back.
  must(await decide(admin.call, child?.id ?? '', 'open'))
  await settles()
  expect(await isOpen(id)).toBe(true)
})

it.each(['account', 'circle'] as const)('closing the %s for now and opening it again opens nothing', async (of) => {
  const { arjun, meera, circle } = family
  const id = await writes(arjun.call, 'By the well', [circle])
  must(await report(meera.call, postOf(id), 'child_sexual'))
  const { id: caseId } = await onlyCase(admin.call)
  must(await looksAt(caseId))
  must(await shutDown(admin.call, caseId, of, 'now'))
  await settles()
  must(await openAgain(admin.call, caseId, of))
  await settles()
  expect(await isOpen(id)).toBe(false)
  expect(await childCases()).toMatchObject([{ decision: 'waiting' }])
})

it('its author goes back to what it said before, and an admin is asked about that', async () => {
  const id = await writes(family.arjun.call, `One ${CHILD}`, [family.circle])
  await settles()
  for (const text of [`Two ${CHILD}`, `Three ${CHILD}`, `One ${CHILD}`]) await changes(id, text)
  const [only, ...others] = await childCases()
  expect(others).toEqual([])
  const looked = must(await looksAt(only?.id ?? ''))
  expect(looked).toMatchObject({ words: `One ${CHILD}` })
  expect(looked).toMatchObject({ earlier: [{ words: `Three ${CHILD}` }, { words: `Two ${CHILD}` }] })
  must(await decide(admin.call, only?.id ?? '', 'closed'))
  await settles()
  expect(await isOpen(id)).toBe(false)
  expect(await casesOf(admin.call)).toEqual([])
  await changes(id, 'Mangoes')
  expect(await isOpen(id)).toBe(true)
})

it('what an order closed stays so, whatever is said about a child case of the same thing', async () => {
  const { arjun, meera, circle } = family
  const id = await writes(arjun.call, 'Mangoes', [circle])
  await settles()
  must(await takeOrder(admin.call, postOf(id)))
  // Only whoever saw it before can still say so.
  await family.world.db.query(`update safety_check set status = 'fine' where post_id = $1`, [id])
  must(await report(meera.call, postOf(id), 'child_sexual'))
  must(await changePost(arjun.call, id, { text: 'More mangoes' }))
  await settles()
  for (const { id: caseId } of await childCases()) must(await decide(admin.call, caseId, 'closed'))
  await settles()
  expect(await isOpen(id)).toBe(false)
})

it('the database refuses it too, wherever it is tried', async () => {
  const id = await foundAndChanged()
  await expect(
    family.world.db.query(`update safety_check set status = 'fine' where post_id = $1`, [id]),
  ).rejects.toThrow('waits for an admin')
})
