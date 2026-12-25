import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASSWORD, relativeIn, setRole } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { clearedIn, daysPass, everything } from '../support/housekeeping'
import {
  goingTo,
  has,
  letterWorld,
  seeLetter,
  sendLetter,
  timelineOf,
  twoWriters,
  writeTo,
  writeToAll,
} from '../support/letters'
import type { LetterWorld, Written, Writers } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { opens, seeMedia, sends } from '../support/media'
import { must } from '../support/people'

const NOTHING = { letters: [], coming: 0 }
let world: LetterWorld
let family: Writers

beforeEach(async () => {
  world = await letterWorld()
  family = await twoWriters(world)
})
afterEach(() => {
  expect(world.problems).toEqual([])
})
const tomorrow = () => ({ at: world.clock.in({ days: 1 }) })
/** With a picture inside. */
async function sending(text: string, more: Written): Promise<{ id: string; mediaId: string }> {
  const { call } = family.arjun
  const mediaId = await sends(world, call, jpeg(), { contentType: 'image/jpeg' })
  const letter = { to: { personId: family.meera.id }, text, mediaIds: [mediaId], ...more }
  return { id: must(await sendLetter(call, family.circle, letter)).id, mediaId }
}
/** Those about letters already in hand. */
async function emailsSoFar(): Promise<number> {
  await world.tick()
  return world.email.sent.length
}
const left = async () => JSON.stringify(await everything(world))

describe('closing an account', () => {
  beforeEach(async () => {
    must(await setRole(family.arjun.call, family.circle, family.meera.id, 'core'))
  })

  it('of the sender: their letters go with them, sent or still on the way', async () => {
    const { arjun, meera } = family
    await sending('Already here', {})
    await sending('Never arrives', { sendAs: tomorrow() })
    expect(await has(meera.call)).toEqual({ letters: ['Already here'], coming: 1 })
    const emails = await emailsSoFar()
    must(await closeAccount(arjun.call, { password: PASSWORD }))
    await world.settle()
    expect(await has(meera.call)).toEqual(NOTHING)
    world.clock.pass({ days: 2 })
    await world.tick()
    expect(await has(meera.call)).toEqual(NOTHING)
    expect(world.email.sent).toHaveLength(emails)
    expect(world.files.stored.size).toBe(0)
    for (const gone of ['Already here', 'Never arrives']) expect(await left()).not.toContain(gone)
  })

  it('of the reader: the sender keeps theirs, and sees which never arrived', async () => {
    const { arjun, meera, circle } = family
    const here = await sending('Already here', {})
    const coming = await sending('Never arrives', { sendAs: tomorrow() })
    const reply = must(await writeTo(meera.call, circle, arjun, 'A reply'))
    must(await closeAccount(meera.call, { password: PASSWORD }))
    world.clock.pass({ days: 2 })
    await world.tick()
    expect((await has(arjun.call)).letters.toSorted()).toEqual(['Already here', 'Never arrives'])
    expect((await seeLetter(arjun.call, reply.id)).ok).toBe(false)
    expect(Object.values(await goingTo(arjun.call, here.id))).toEqual(['landed'])
    expect(Object.values(await goingTo(arjun.call, coming.id))).toEqual(['not_delivered'])
    expect(await opens(world, arjun.call, here.mediaId)).not.toBeNull()
    expect(await left()).not.toContain('meera@example.com')
  })
})

it('closing a circle takes the letters to everyone, stops those on their way, and leaves what is in hand', async () => {
  const { arjun, meera, circle } = family
  const all = await sending('For everyone', { to: 'everyone' })
  const mine = await sending('In your hands', {})
  const coming = await sending('Never arrives', { sendAs: tomorrow() })
  const emails = await emailsSoFar()
  must(await closeCircle(arjun.call, circle, 'Raman family', { password: PASSWORD }))
  world.clock.pass({ days: 2 })
  await world.tick()

  expect(await has(meera.call)).toEqual({ letters: ['In your hands'], coming: 0 })
  expect((await timelineOf(meera.call)).items.map(({ id }) => id)).toEqual([mine.id])
  expect(await opens(world, meera.call, mine.mediaId)).not.toBeNull()
  expect(await goingTo(arjun.call, coming.id)).toEqual({ Meera: 'not_delivered' })
  for (const { call } of [arjun, meera]) {
    expect((await seeLetter(call, all.id)).ok).toBe(false)
    expect((await seeMedia(call, all.mediaId)).ok).toBe(false)
  }
  expect(await left()).not.toContain('For everyone')
  expect(await left()).not.toContain(circle.id)
  expect(world.email.sent).toHaveLength(emails)
})

describe('the nightly clean-up', () => {
  it('leaves letters and their files alone, on their way or landed, however old', async () => {
    const { arjun, meera, circle } = family
    const coming = await sending('Still coming', { sendAs: { at: world.clock.in({ days: 100 }) } })
    const here = await sending('Already here', {})
    must(await writeToAll(arjun.call, circle, 'For everyone'))
    await world.tick()
    await daysPass(world, 60)

    const shown = await world.cleanUp({ confirm: false })
    expect(clearedIn(shown)).not.toContain('unusedUploads')
    expect(clearedIn(shown)).not.toContain('lostFiles')
    expect(shown.missingFiles).toBe(0)
    await world.cleanUp()
    expect((await has(meera.call)).coming).toBe(1)
    for (const { mediaId } of [coming, here]) expect(await opens(world, arjun.call, mediaId)).not.toBeNull()
    // The day it lands has moved back with everything else.
    world.clock.pass({ days: 41 })
    expect((await has(meera.call)).letters.toSorted()).toEqual(['Already here', 'For everyone', 'Still coming'])
  })

  it('says and reports nothing about a letter', async () => {
    await relativeIn(world, family.circle, 'Kavya')
    await sending('A secret', { sendAs: tomorrow() })
    expect(JSON.stringify(await world.cleanUp({ confirm: false }))).not.toMatch(/secret|letter|Meera|Arjun/iu)
  })
})
