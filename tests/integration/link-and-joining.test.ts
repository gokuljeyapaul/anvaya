import { expect, it, vi } from 'vitest'
import { appaJoins, arjunAsksAppa, must, storyIn, appaIn } from '../support/people'
import { createWorld } from '../support/world'
import { WEBM } from '../support/made/voices'

/** Once somebody has joined, their link no longer opens. So this is an answer that was still on its way. */
it.each([true, false])(
  'a link’s "%s" to AI, arriving after Appa joined, never replaces what he chose',
  async (aiAllowed) => {
    const world = await createWorld()
    const asked = await arjunAsksAppa(world)
    const link = world.browser(asked.linkUrl)
    const { audioId, uploadUrl } = must(await link('startAnswerUpload', WEBM))
    world.upload(uploadUrl)
    let letGo = (): void => undefined
    const held = new Promise<void>((resolve) => (letGo = resolve))
    const size = world.files.size.bind(world.files)
    const looking = vi.spyOn(world.files, 'size').mockImplementationOnce(async (path) => {
      await held
      return size(path)
    })
    const answering = link('answer', { audioId, aiAllowed })
    await vi.waitFor(() => {
      expect(looking).toHaveBeenCalled()
    })

    const appa = await appaJoins(world, asked)
    must(await appa('setConsent', { kind: 'ai_processing', granted: !aiAllowed }))
    letGo()
    must(await answering)
    await world.settle()

    // His story is kept either way.
    await storyIn(asked)
    const { rows } = await world.db.query('select granted from consent where person_id = $1', [appaIn(asked.circle)])
    expect(rows).toEqual([{ granted: !aiAllowed }])
    expect(world.problems).toEqual([])
  },
)
