import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { beforeAppaJoins, joinsAsAppa, saysIsThem, SECRETS } from '../support/confirming'
import type { Before, Joined } from '../support/confirming'
import {
  allowAi,
  catchUp,
  draftWorld,
  readLetterIn,
  seeDraft,
  showsPage,
  speaks,
  SPOKEN,
  startDraft,
  times,
  WRITTEN,
} from '../support/letter-drafts'
import type { DraftWorld } from '../support/letter-drafts'
import { has, seeLetter, sendLetter } from '../support/letters'
import { seeMedia } from '../support/media'
import { must } from '../support/people'

vi.setConfig({ testTimeout: 30_000 })

const HIDDEN = { ok: false, error: 'not_found' }
const IN_HINDI = `[hi-IN] ${SECRETS.letter}`

let world: DraftWorld
let family: Before
let appa: Joined

beforeEach(async () => {
  world = await draftWorld()
  family = await beforeAppaJoins(world)
  appa = await joinsAsAppa(world, family)
})
afterEach(() => {
  expect(world.problems).toEqual([])
})
const says = async (isThem: boolean) => must(await saysIsThem(family.meera.call, family.circle, appa.id, isThem))

describe('a letter that waits for Meera to say that it is him', () => {
  // Its own language needs no AI, so nothing else would stop it.
  const LANGUAGES = ['en-IN', 'hi-IN', 'ta-IN']
  const read = (language: string) => readLetterIn(appa.call, family.letterId, language)

  it('can’t be read in any language, costs nothing, and doesn’t show whether she allows AI', async () => {
    for (const granted of [false, true]) {
      await allowAi(family.meera.call, granted)
      for (const language of LANGUAGES) expect(await read(language)).toEqual(HIDDEN)
    }
    await catchUp(world)
    expect(times(world.helpers, 'translate_letter')).toBe(0)
  })

  it('stays closed when its translation is there already, opens with her yes, and closes with "Not them"', async () => {
    await allowAi(family.meera.call)
    must(await readLetterIn(family.meera.call, family.letterId, 'hi-IN'))
    await catchUp(world)
    for (const language of LANGUAGES) expect(await read(language)).toEqual(HIDDEN)

    await says(true)
    expect(must(await read('hi-IN'))).toMatchObject({ status: 'ready', text: IN_HINDI })
    await says(false)
    for (const language of LANGUAGES) expect(await read(language)).toEqual(HIDDEN)
    expect(must(await readLetterIn(family.meera.call, family.letterId, 'hi-IN')).text).toBe(IN_HINDI)
    expect(times(world.helpers, 'translate_letter')).toBe(1)
  })
})

describe('a draft to Appa after "Not them"', () => {
  it.each([
    { source: 'spoken', make: speaks, textFrom: 'speech', text: SPOKEN },
    { source: 'handwritten', make: showsPage, textFrom: 'pages', text: WRITTEN },
  ])('is refused when $source, stays as it was, and can be sent once she changes her mind', async (made) => {
    const { call } = family.meera
    await allowAi(call)
    const { id: draftId } = must(await startDraft(call, [await made.make(world, call)]))
    await catchUp(world)
    const draft = must(await seeDraft(call, draftId))
    expect(draft).toMatchObject({ status: 'ready', text: made.text })
    const sends = () => sendLetter(call, family.circle, { to: { personId: appa.id }, text: made.text, draftId })

    await says(false)
    expect(await sends()).toEqual({ ok: false, error: 'said_not_them' })
    await catchUp(world)
    expect(must(await seeDraft(call, draftId))).toEqual(draft)
    for (const { id } of draft.media) must(await seeMedia(call, id))
    const paid = world.helpers.asked.length

    await says(true)
    const { id } = must(await sends())
    expect(must(await seeLetter(appa.call, id))).toMatchObject({ text: made.text, textFrom: made.textFrom })
    expect((await has(appa.call)).letters.filter((text) => text === made.text)).toHaveLength(1)
    expect(await seeDraft(call, draftId)).toEqual(HIDDEN)
    expect(world.helpers.asked).toHaveLength(paid)
  })
})
