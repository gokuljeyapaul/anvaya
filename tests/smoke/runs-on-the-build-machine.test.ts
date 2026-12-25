import { expect, it, vi } from 'vitest'
import { TOOTH_STORY } from '../../api/src/integrations/fake'
import { appaSends, listen, madeUpRecording, startsLocally, watchTerminal } from '../support/local'
import { arjunAsksAppa, must, storyIn } from '../support/people'
import { atHome } from '../support/home'

const start = startsLocally()

it('a family can use Anvaya with no account anywhere, and it remembers them', async () => {
  watchTerminal()
  const local = await start()
  const recording = madeUpRecording()
  const asked = await arjunAsksAppa(local)
  await appaSends(local, asked.linkUrl, recording, true)

  const checkEverything = async () => {
    const story = await vi.waitFor(
      async () => {
        const found = await storyIn(asked)
        expect(found.understanding).toMatchObject({ status: 'ready', transcript: TOOTH_STORY })
        return found
      },
      { timeout: 5000 },
    )
    const { url } = must(await asked.arjun('play', { turnId: story.id }))
    expect(Buffer.from((await listen(url)).bytes).equals(recording)).toBe(true)
    return { story, home: must(await atHome(asked.arjun)) }
  }

  const before = await checkEverything()
  await local.restart()
  expect(await checkEverything()).toEqual(before)
}, 30_000)
