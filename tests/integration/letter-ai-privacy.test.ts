import type { Call } from '../../web/src/api/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { relativeIn } from '../support/circles'
import { everything } from '../support/housekeeping'
import { allowAi, catchUp, draftWorld, readLetterIn, seeDraft, showsPage, startDraft } from '../support/letter-drafts'
import type { DraftWorld } from '../support/letter-drafts'
import {
  circleTimelineOf,
  seeLetter,
  seeLetters,
  sendLetter,
  timelineOf,
  twoWriters,
  writeTo,
} from '../support/letters'
import { appaJoins, arjunAsksAppa, must } from '../support/people'

const CROSSED_OUT = ['Ravi', 'the house']

let world: DraftWorld
beforeEach(async () => {
  world = await draftWorld()
})

describe('words the writer may have crossed out', () => {
  it.each(['Dear Meera, come soon.', ''])(
    'are shown to the writer alone, and are never in the letter, when the rest says "%s"',
    async (text) => {
      const { arjun, meera, circle } = await twoWriters(world)
      await allowAi(arjun.call)
      const reading = { status: 'done', text, doubtful: CROSSED_OUT } as const
      world.helpers.ai.pages.fetchReading = () => Promise.resolve(reading)
      const page = await showsPage(world, arjun.call)
      const { id: draftId } = must(await startDraft(arjun.call, [page]))
      await catchUp(world)
      expect(must(await seeDraft(arjun.call, draftId))).toMatchObject({ status: 'ready', text, doubtful: CROSSED_OUT })
      expect(await seeDraft(meera.call, draftId)).toEqual({ ok: false, error: 'not_found' })
      const shownTo = async (call: Call) =>
        JSON.stringify([await timelineOf(call), await circleTimelineOf(call, circle), await seeLetters(call)])
      expect(await shownTo(meera.call)).not.toContain('Ravi')

      const words = text === '' ? null : text
      const { id } = must(await sendLetter(arjun.call, circle, { to: { personId: meera.id }, text: words, draftId }))
      await world.settle()
      for (const { call } of [arjun, meera]) {
        const letter = must(await seeLetter(call, id))
        expect(letter.text).toBe(words)
        const seen = `${JSON.stringify(letter)} ${await shownTo(call)}`
        for (const word of CROSSED_OUT) expect(seen).not.toContain(word)
      }
      // Once it is sent, nobody keeps them.
      const left = JSON.stringify(await everything(world))
      for (const word of CROSSED_OUT) expect(left).not.toContain(word)
      expect(world.problems).toEqual([])
    },
  )
})

/** Once somebody has joined, their link no longer opens. So this can only be an answer that was still arriving. */
it('a no to AI through a private link deletes the translations of that writer’s letters, and nobody else’s', async () => {
  const asked = await arjunAsksAppa(world)
  const { arjun, circle } = asked
  const link = world.browser(asked.linkUrl)
  const { audioId, uploadUrl } = must(await link('startAnswerUpload', { contentType: 'audio/webm' }))
  world.upload(uploadUrl)
  let letGo = (): void => undefined
  const held = new Promise<void>((resolve) => (letGo = resolve))
  const size = world.files.size.bind(world.files)
  let isHeld = false
  world.files.size = async (path) => {
    isHeld = true
    await held
    return size(path)
  }
  const answering = link('answer', { audioId, aiAllowed: false })
  await vi.waitFor(() => {
    expect(isHeld).toBe(true)
  })

  const appa = await appaJoins(world, asked)
  const meera = await relativeIn(world, circle, 'Meera')
  for (const call of [appa, arjun]) await allowAi(call)
  const appas = must(await writeTo(appa, circle, meera, 'The mangoes came')).id
  const arjuns = must(await writeTo(arjun, circle, meera, 'So sweet')).id
  const read = async (id: string) => readLetterIn(meera.call, id, 'hi-IN')
  for (const id of [appas, arjuns]) must(await read(id))
  await catchUp(world)
  expect(must(await read(appas)).text).toBe('[hi-IN] The mangoes came')

  letGo()
  must(await answering)
  await world.settle()
  expect(await read(appas)).toEqual({ ok: false, error: 'ai_not_allowed' })
  expect(JSON.stringify(await everything(world))).not.toContain('[hi-IN] The mangoes')
  expect(must(await seeLetter(meera.call, appas)).text).toBe('The mangoes came')
  expect(must(await read(arjuns)).text).toBe('[hi-IN] So sweet')
  expect(world.problems).toEqual([])
})
