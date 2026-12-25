import { contract } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { relativeIn } from '../support/circles'
import type { Someone } from '../support/circles'
import {
  allowAi,
  catchUp,
  draftWorld,
  failure,
  seeDraft,
  showsPage,
  speaks,
  SPOKEN,
  startDraft,
  times,
  WRITTEN,
} from '../support/letter-drafts'
import type { DraftWorld } from '../support/letter-drafts'
import { has, seeLetter, sendLetter, twoWriters } from '../support/letters'
import type { Writers, Written } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { opens, seeMedia, sends } from '../support/media'
import { must } from '../support/people'

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }

it('are offered to whoever is signed in, and seen by one person', () => {
  const offered = new Map<string, unknown>(Object.entries(contract))
  expect(offered.get('startLetterDraft')).toMatchObject({ method: 'POST', path: '/letter-drafts' })
  expect(offered.get('seeLetterDraft')).toMatchObject({
    method: 'GET',
    path: '/letter-drafts/:draftId',
    access: { who: 'member', action: 'see_letter_draft', thing: 'letter_draft' },
  })
})

describe('a letter that is spoken or handwritten', () => {
  let world: DraftWorld
  let family: Writers
  let arjun: Someone

  beforeEach(async () => {
    world = await draftWorld()
    family = await twoWriters(world)
    arjun = family.arjun
    await allowAi(arjun.call)
  })
  const nothingAsked = () => {
    expect(world.helpers.steps).toEqual([])
  }
  /** A draft whose work is over, however it went. */
  async function drafted(mediaIds: string[], more = {}): Promise<string> {
    const { id } = must(await startDraft(arjun.call, mediaIds, more))
    await catchUp(world, 5)
    return id
  }
  const sendsIt = (more: Written) =>
    sendLetter(arjun.call, family.circle, { to: { personId: family.meera.id }, ...more })

  describe('as a draft', () => {
    afterEach(() => {
      expect(world.problems).toEqual([])
    })

    it('says it is being worked on, then shows the words, and sends nothing', async () => {
      world.helpers.working = true
      const recording = await speaks(world, arjun.call)
      const started = must(await startDraft(arjun.call, [recording]))
      expect(started).toMatchObject({ status: 'waiting', text: null, media: [{ id: recording }] })
      await catchUp(world)
      expect(must(await seeDraft(arjun.call, started.id))).toMatchObject({ status: 'waiting', text: null })
      world.helpers.working = false
      await catchUp(world)
      expect(must(await seeDraft(arjun.call, started.id))).toMatchObject({ status: 'ready', text: SPOKEN })
      expect(await has(family.meera.call)).toEqual({ letters: [], coming: 0 })
      expect(world.email.sent).toEqual([])
    })

    it('reads ten pages in the order they were given, without what a picture hides', async () => {
      const pages: string[] = []
      for (const orientation of [3, 1, 2, 4, 5, 6, 7, 8, 1, 2]) {
        pages.push(await showsPage(world, arjun.call, orientation))
      }
      const id = await drafted(pages)
      const seen = must(await seeDraft(arjun.call, id))
      expect(seen).toMatchObject({ status: 'ready', text: WRITTEN })
      expect(seen.media.map((one) => one.id)).toEqual(pages)
      const cleaned = await Promise.all(pages.map(async (page) => (await opens(world, arjun.call, page))?.bytes))
      expect(world.helpers.asked[0]?.files).toEqual(cleaned)
    })

    it('is worked on in the language it is in, or the one its writer uses', async () => {
      await drafted([await speaks(world, arjun.call)])
      await drafted([await speaks(world, arjun.call)], { language: 'ta-IN' })
      await drafted([await showsPage(world, arjun.call)], { language: 'hi-IN' })
      expect(world.helpers.asked.map(({ language }) => language)).toEqual(['en-IN', 'ta-IN', 'hi-IN'])
    })

    it('belongs to its writer alone', async () => {
      const id = await drafted([await speaks(world, arjun.call)])
      const kavya = await relativeIn(world, family.circle, 'Kavya')
      for (const { call } of [family.meera, kavya]) {
        expect(await seeDraft(call, id)).toEqual(HIDDEN)
        const letter = { to: 'everyone', text: 'Mine now', draftId: id } as const
        expect(await sendLetter(call, family.circle, letter)).toEqual(INVALID)
      }
      expect((await seeDraft(world.browser(), id)).ok).toBe(false)
      expect(must(await seeDraft(arjun.call, id)).status).toBe('ready')
    })

    it('needs its writer to allow AI, and says so', async () => {
      const refused = { ok: false, error: 'ai_not_allowed' }
      const media = [await speaks(world, arjun.call), await showsPage(world, arjun.call)]
      await allowAi(arjun.call, false)
      for (const one of media) expect(await startDraft(arjun.call, [one])).toEqual(refused)
      // The consent of whoever it is for changes nothing.
      await allowAi(family.meera.call)
      for (const one of media) expect(await startDraft(arjun.call, [one])).toEqual(refused)
      await catchUp(world)
      nothingAsked()
      must(await sendsIt({ mediaIds: media }))
    })

    it('is made from one recording or up to ten pages, and nothing else', async () => {
      const voice = () => speaks(world, arjun.call)
      const page = () => showsPage(world, arjun.call)
      const eleven: string[] = []
      for (let count = 0; count < 11; count += 1) eleven.push(await page())
      const picture = await sends(world, arjun.call, jpeg(), { contentType: 'image/jpeg' })
      const theirs = await speaks(world, family.meera.call)
      const once = await page()
      const wrong = [
        [],
        [await voice(), await voice()],
        [await voice(), await page()],
        eleven,
        [picture],
        [theirs],
        [once, once],
        [crypto.randomUUID()],
      ]
      for (const mediaIds of wrong) expect(await startDraft(arjun.call, mediaIds)).toEqual(INVALID)
      expect(await startDraft(arjun.call, [once], { language: 'xx-IN' })).toEqual(INVALID)
      await catchUp(world)
      nothingAsked()
    })
  })

  describe('when it is sent', () => {
    it('says what its writer made of it, and where the words came from', async () => {
      const recording = await speaks(world, arjun.call)
      const draftId = await drafted([recording])
      const text = 'Dear Meera, the MANGOES came!'
      const { id } = must(await sendsIt({ text, draftId }))
      const seen = must(await seeLetter(family.meera.call, id))
      expect(seen).toMatchObject({ text, textFrom: 'speech', media: [] })
      await world.settle()
      expect(await seeDraft(arjun.call, draftId)).toEqual(HIDDEN)
      // It didn't go along, so nobody needs it any more.
      expect(await seeMedia(arjun.call, recording)).toEqual(HIDDEN)
      expect(world.files.stored.size).toBe(0)
      expect(await sendsIt({ text, draftId })).toEqual(INVALID)
    })

    it('takes the recording along only when its writer says so', async () => {
      const recording = await speaks(world, arjun.call)
      const draftId = await drafted([recording])
      const { id } = must(await sendsIt({ text: SPOKEN, mediaIds: [recording], draftId }))
      await world.settle()
      expect(must(await seeLetter(family.meera.call, id)).media.map((one) => one.id)).toEqual([recording])
      expect(await opens(world, family.meera.call, recording)).not.toBeNull()
    })

    it('always takes every page along, once and in order', async () => {
      const pages = [await showsPage(world, arjun.call, 2), await showsPage(world, arjun.call, 1)]
      const draftId = await drafted(pages)
      const { id } = must(await sendsIt({ text: WRITTEN, mediaIds: pages.slice(1), draftId }))
      const seen = must(await seeLetter(family.meera.call, id))
      expect(seen.textFrom).toBe('pages')
      expect(seen.media.map((one) => one.id)).toEqual(pages)
    })

    it('says nothing about AI in a letter somebody typed', async () => {
      const page = await showsPage(world, arjun.call)
      const { id } = must(await sendsIt({ text: 'I typed this', mediaIds: [page] }))
      expect(must(await seeLetter(family.meera.call, id))).not.toHaveProperty('textFrom')
    })
  })

  describe("when the pages can't be typed out", () => {
    it.each([
      ['pages are off', 'PagesAreOff', false],
      ['they could not be read', 'NothingWritten', true],
    ])('because %s, it says so, and they still go as pictures', async (_why, name, charged) => {
      world.helpers.before[charged ? 'look_pages' : 'start_pages'] = () => {
        throw failure(name, charged, 'give_up')
      }
      const page = await showsPage(world, arjun.call)
      const draftId = await drafted([page])
      expect(must(await seeDraft(arjun.call, draftId))).toMatchObject({ status: 'failed', text: null })
      expect(times(world.helpers, 'start_pages')).toBe(1)
      const { id } = must(await sendsIt({ draftId }))
      const seen = must(await seeLetter(family.meera.call, id))
      expect(seen).toMatchObject({ text: null, media: [{ id: page }] })
      expect(seen).not.toHaveProperty('textFrom')
      expect(world.problems.map(String).join()).not.toContain(SPOKEN)
    })

    it('because it takes too long, they can go already, and stay as they were sent', async () => {
      world.helpers.working = true
      const page = await showsPage(world, arjun.call)
      const draftId = await drafted([page])
      const { id } = must(await sendsIt({ text: 'See the card', draftId }))
      world.helpers.working = false
      await catchUp(world)
      const seen = must(await seeLetter(family.meera.call, id))
      expect(seen).toMatchObject({ text: 'See the card', media: [{ id: page }] })
      expect(seen).not.toHaveProperty('textFrom')
      expect(await seeDraft(arjun.call, draftId)).toEqual(HIDDEN)
      expect(world.problems).toEqual([])
    })
  })
})
