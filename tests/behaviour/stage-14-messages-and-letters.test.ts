import { beforeEach, describe, expect, it } from 'vitest'
import { leaveCircle } from '../support/circles'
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
import {
  goingTo,
  has,
  seeEnvelopes,
  seeLetter,
  seeLetters,
  sendLetter,
  takeBack,
  twoWriters,
  writeTo,
} from '../support/letters'
import type { Writers } from '../support/letters'
import { opens } from '../support/media'
import { must } from '../support/people'

const TEXT = 'The mangoes came, and I thought of you.'

describe('14. Messages and letters', () => {
  let world: DraftWorld
  let family: Writers
  let id: string

  /** Noon in Chennai, where Arjun is. Meera is in Singapore. */
  beforeEach(async () => {
    world = await draftWorld({}, '2027-01-10T06:30:00.000Z')
    family = await twoWriters(world)
  })
  const arjunPosts = async () => {
    ;({ id } = must(await writeTo(family.arjun.call, family.circle, family.meera, TEXT, 'post')))
  }

  it('14.1 A letter takes about as long as the post would between the two cities. Chennai to Singapore takes 3 days.', async () => {
    await arjunPosts()
    const { deliveries } = must(await seeLetter(family.arjun.call, id))
    expect(deliveries).toMatchObject([{ landsOn: '2027-01-13', landsAt: '2027-01-13T01:00:00.000Z' }])
  })

  it("14.2 Until it lands, the person it's for sees only that a letter is on its way and from whom. They can't see what's inside, even through the API.", async () => {
    await arjunPosts()
    const { call } = family.meera
    const envelope = { id, from: { personId: family.arjun.id, name: 'Arjun' }, onItsWay: true, landsOn: '2027-01-13' }
    expect(must(await seeEnvelopes(call)).items).toEqual([envelope])
    expect(must(await seeLetters(call)).items).toEqual([])
    expect(await seeLetter(call, id)).toEqual({ ok: false, error: 'not_found' })
  })

  it('14.3 The sender can take it back until it lands.', async () => {
    await arjunPosts()
    must(await takeBack(family.arjun.call, id))
    expect(await has(family.meera.call)).toEqual({ letters: [], coming: 0 })
    await arjunPosts()
    world.clock.pass({ days: 3 })
    expect(await takeBack(family.arjun.call, id)).toEqual({ ok: false, error: 'letter_landed' })
  })

  it('14.4 It lands once, at the right moment in any time zone, even if the server was asleep.', async () => {
    await arjunPosts()
    world.clock.set('2027-01-13T00:59:59.999Z')
    expect(await has(family.meera.call)).toEqual({ letters: [], coming: 1 })
    world.clock.set('2027-01-13T01:00:00.000Z')
    expect(await has(family.meera.call)).toEqual({ letters: [TEXT], coming: 0 })
    world.clock.pass({ days: 7 })
    for (let time = 0; time < 3; time += 1) await world.tick()
    expect(await has(family.meera.call)).toEqual({ letters: [TEXT], coming: 0 })
    expect(world.email.sent.map(({ to }) => to)).toEqual(['meera@example.com'])
  })

  it("14.5 If either person leaves the circle before it lands, it isn't delivered.", async () => {
    await arjunPosts()
    must(await leaveCircle(family.meera.call, family.circle))
    world.clock.pass({ days: 4 })
    expect(await has(family.meera.call)).toEqual({ letters: [], coming: 0 })
    expect(await goingTo(family.arjun.call, id)).toEqual({ Meera: 'not_delivered' })
  })

  it("14.6 Someone who can't or won't type can speak a letter. It is written neatly, and they see or hear it before it goes. Their recording can go with it.", async () => {
    const { arjun, meera, circle } = family
    await allowAi(arjun.call)
    const recording = await speaks(world, arjun.call)
    const { id: draftId } = must(await startDraft(arjun.call, [recording]))
    await catchUp(world)
    const { text, media } = must(await seeDraft(arjun.call, draftId))
    expect(text).toBe(SPOKEN)
    expect(await opens(world, arjun.call, media[0]?.id ?? '')).not.toBeNull()
    expect(await has(meera.call)).toEqual({ letters: [], coming: 0 })
    const letter = { to: { personId: meera.id }, text, mediaIds: [recording], draftId }
    ;({ id } = must(await sendLetter(arjun.call, circle, letter)))
    expect(must(await seeLetter(meera.call, id))).toMatchObject({ text: SPOKEN, media: [{ id: recording }] })
  })

  it('14.7 A handwritten page or recipe card can be read and typed out. The picture always stays beside it, because the reading may be wrong.', async () => {
    const { arjun, meera, circle } = family
    await allowAi(arjun.call)
    const page = await showsPage(world, arjun.call)
    const { id: draftId } = must(await startDraft(arjun.call, [page]))
    await catchUp(world)
    const { text } = must(await seeDraft(arjun.call, draftId))
    expect(text).toBe(WRITTEN)
    // The app leaves the picture out here, and it goes all the same.
    ;({ id } = must(await sendLetter(arjun.call, circle, { to: { personId: meera.id }, text, draftId })))
    const seen = must(await seeLetter(meera.call, id))
    expect(seen).toMatchObject({ text: WRITTEN, textFrom: 'pages', media: [{ id: page }] })
  })

  it("14.8 A letter can be read in the reader's own language, with the original one tap away. A family's private letter is translated only if its writer has allowed AI.", async () => {
    const { arjun, meera, circle } = family
    ;({ id } = must(await writeTo(arjun.call, circle, meera, TEXT)))
    expect(await readLetterIn(meera.call, id, 'ta-IN')).toEqual({ ok: false, error: 'ai_not_allowed' })
    expect(times(world.helpers, 'translate_letter')).toBe(0)
    await allowAi(arjun.call)
    must(await readLetterIn(meera.call, id, 'ta-IN'))
    await catchUp(world)
    expect(must(await readLetterIn(meera.call, id, 'ta-IN'))).toMatchObject({ text: `[ta-IN] ${TEXT}` })
    expect(must(await seeLetter(meera.call, id)).text).toBe(TEXT)
  })
})
