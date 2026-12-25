import { inspect } from 'node:util'
import { contract } from '@anvaya/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import { newPerson, relativeIn } from '../support/circles'
import { everything } from '../support/housekeeping'
import {
  allowAi,
  catchUp,
  draftWorld,
  failure,
  readLetterIn,
  showsPage,
  startDraft,
  times,
} from '../support/letter-drafts'
import type { DraftWorld, Helpers } from '../support/letter-drafts'
import { removeLetter, seeLetter, sendLetter, twoWriters, writeTo, writeToAll } from '../support/letters'
import type { Writers } from '../support/letters'
import { sends } from '../support/media'
import { jpeg } from '../support/made/jpeg'
import { must } from '../support/people'

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }
const REFUSED = { ok: false, error: 'ai_not_allowed' }
const MANGOES = 'The mangoes came, and I thought of you.'
const IN_TAMIL = `[ta-IN] ${MANGOES}`

it('is asked for with PUT, by whoever may see the letter', () => {
  expect(new Map<string, unknown>(Object.entries(contract)).get('readLetterIn')).toMatchObject({
    method: 'PUT',
    path: '/letters/:letterId/translations/:language',
    access: { who: 'member', action: 'see_letter', thing: 'letter' },
  })
})

describe('a letter in another language', () => {
  let world: DraftWorld
  let family: Writers
  let helpers: Helpers

  const start = async (dailyLimitPaise = 7500) => {
    world = await draftWorld({ dailyLimitPaise })
    ;({ helpers } = world)
    family = await twoWriters(world)
    await allowAi(family.arjun.call)
  }
  beforeEach(() => start())

  const toMeera = async () => must(await writeTo(family.arjun.call, family.circle, family.meera, MANGOES)).id
  const inTamil = (id: string, { call } = family.meera) => readLetterIn(call, id, 'ta-IN')

  it('is made once, kept, and leaves the original as it was', async () => {
    const id = await toMeera()
    expect(times(helpers, 'translate_letter')).toBe(0)
    expect(must(await inTamil(id))).toEqual({ language: 'ta-IN', status: 'working', text: null })
    await catchUp(world)
    for (let time = 0; time < 3; time += 1) {
      expect(must(await inTamil(id))).toEqual({ language: 'ta-IN', status: 'ready', text: IN_TAMIL })
      await catchUp(world)
    }
    must(await readLetterIn(family.meera.call, id, 'hi-IN'))
    await catchUp(world)
    expect(helpers.asked).toEqual([
      { step: 'translate_letter', language: 'en-IN', to: 'ta-IN', text: MANGOES },
      { step: 'translate_letter', language: 'en-IN', to: 'hi-IN', text: MANGOES },
    ])
    expect(must(await seeLetter(family.meera.call, id)).text).toBe(MANGOES)
    expect(world.problems).toEqual([])
  })

  it('is shared by everyone the letter is for', async () => {
    const kavya = await relativeIn(world, family.circle, 'Kavya')
    const { id } = must(await writeToAll(family.arjun.call, family.circle, MANGOES))
    await Promise.all([inTamil(id), inTamil(id, kavya), inTamil(id)])
    await catchUp(world)
    for (const reader of [family.meera, kavya]) expect(must(await inTamil(id, reader)).text).toBe(IN_TAMIL)
    expect(times(helpers, 'translate_letter')).toBe(1)
  })

  it('needs the writer to allow AI, not the reader', async () => {
    const id = await toMeera()
    await allowAi(family.arjun.call, false)
    await allowAi(family.meera.call)
    expect(await inTamil(id)).toEqual(REFUSED)
    await catchUp(world)
    expect(helpers.steps).toEqual([])
    expect(must(await seeLetter(family.meera.call, id)).text).toBe(MANGOES)
  })

  it('is not made when the writer changes their mind first', async () => {
    await start(0)
    const id = await toMeera()
    must(await inTamil(id))
    await catchUp(world)
    await allowAi(family.arjun.call, false)
    await catchUp(world)
    expect(await inTamil(id)).toEqual(REFUSED)
    expect(helpers.steps).toEqual([])
  })

  it('is deleted when the writer no longer allows AI, and can be made again if they do', async () => {
    const { arjun, meera, circle } = family
    const id = await toMeera()
    const theirs = must(await writeTo(meera.call, circle, arjun, 'So sweet')).id
    await allowAi(meera.call)
    must(await inTamil(id))
    must(await inTamil(theirs, arjun))
    await catchUp(world)
    await allowAi(arjun.call, false)
    await world.settle()
    expect(await inTamil(id)).toEqual(REFUSED)
    expect(JSON.stringify(await everything(world))).not.toContain(IN_TAMIL)
    // Another writer's stays.
    expect(must(await inTamil(theirs, arjun)).text).toBe('[ta-IN] So sweet')

    await allowAi(arjun.call)
    expect(must(await inTamil(id))).toMatchObject({ status: 'working', text: null })
    await catchUp(world)
    expect(must(await inTamil(id)).text).toBe(IN_TAMIL)
    expect(times(helpers, 'translate_letter')).toBe(3)
  })

  it('is only for those who may read the letter, and only once it has landed', async () => {
    const { arjun, meera, circle } = family
    const kavya = await relativeIn(world, circle, 'Kavya')
    const suresh = await newPerson(world, 'Suresh')
    const { id } = must(await writeTo(arjun.call, circle, meera, MANGOES, { at: world.clock.in({ days: 1 }) }))
    for (const reader of [meera, kavya, suresh]) expect(await inTamil(id, reader)).toEqual(HIDDEN)
    // Even the refusal would tell something about a letter that is still on its way.
    await allowAi(arjun.call, false)
    expect(await inTamil(id)).toEqual(HIDDEN)
    await allowAi(arjun.call)
    await catchUp(world)
    expect(helpers.steps).toEqual([])

    world.clock.pass({ days: 2 })
    for (const reader of [kavya, suresh]) expect(await inTamil(id, reader)).toEqual(HIDDEN)
    must(await inTamil(id))
    must(await removeLetter(meera.call, id))
    expect(await inTamil(id)).toEqual(HIDDEN)
  })

  it('costs nothing when the letter is in that language already, or has no words', async () => {
    const id = await toMeera()
    const same = must(await readLetterIn(family.meera.call, id, 'en-IN'))
    expect(same).toEqual({ language: 'en-IN', status: 'ready', text: MANGOES })
    const mediaIds = [await sends(world, family.arjun.call, jpeg(), { contentType: 'image/jpeg' })]
    const picture = must(await sendLetter(family.arjun.call, family.circle, { to: 'everyone', mediaIds }))
    expect(await inTamil(picture.id)).toEqual(INVALID)
    expect(await readLetterIn(family.meera.call, id, 'xx-IN')).toEqual(INVALID)
    await catchUp(world)
    expect(helpers.steps).toEqual([])
  })

  it('is made from the language the letter was spoken or written in', async () => {
    const { arjun, meera, circle } = family
    const page = await showsPage(world, arjun.call)
    const { id: draftId } = must(await startDraft(arjun.call, [page], { language: 'hi-IN' }))
    await catchUp(world)
    const letter = must(await sendLetter(arjun.call, circle, { to: { personId: meera.id }, text: 'Do cup', draftId }))
    must(await inTamil(letter.id))
    await catchUp(world)
    expect(helpers.asked.at(-1)).toMatchObject({ language: 'hi-IN', to: 'ta-IN' })
  })

  it('waits at the daily limit, and says so', async () => {
    await start(0)
    const id = await toMeera()
    must(await inTamil(id))
    await catchUp(world, 5)
    expect(must(await inTamil(id))).toEqual({ language: 'ta-IN', status: 'daily_limit', text: null })
    expect(helpers.steps).toEqual([])
  })

  it('is tried three times, and a failure quotes nothing', async () => {
    helpers.before.translate_letter = () => {
      throw failure('Sarvam503', true, 'retry')
    }
    const id = await toMeera()
    must(await inTamil(id))
    await catchUp(world, 6)
    expect(must(await inTamil(id))).toEqual({ language: 'ta-IN', status: 'failed', text: null })
    expect(times(helpers, 'translate_letter')).toBe(3)
    expect(world.problems).not.toEqual([])
    expect(inspect(world.problems, { depth: 10 })).not.toMatch(/mangoes/u)
  })

  it('goes with the letter once nobody has it', async () => {
    const id = await toMeera()
    must(await inTamil(id))
    await catchUp(world)
    must(await removeLetter(family.meera.call, id))
    must(await removeLetter(family.arjun.call, id))
    await world.settle()
    expect(JSON.stringify(await everything(world))).not.toContain(MANGOES)
  })
})
