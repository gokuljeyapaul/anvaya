import { beforeEach, describe, expect, it } from 'vitest'
import { text } from '../support/made/bytes'
import type { Bytes } from '../support/made/bytes'
import { hiddenIn } from '../support/made/hidden'
import { jpeg } from '../support/made/jpeg'
import { mp4 } from '../support/made/mp4'
import { VOICES, WEBM } from '../support/made/voices'
import { arjunAsksAppa, ask, appaIn, must, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const TOO_BIG = (VOICES['audio/webm']?.() ?? new Uint8Array()).length + 1_100_000

/** A real recording, with far too much after it. */
function endless(): Bytes {
  const file = new Uint8Array(TOO_BIG)
  file.set(VOICES['audio/webm']?.() ?? [])
  return file
}

/** The recordings families already make go through the same door as every other file. */
describe('a recording that is not what it says', () => {
  let world: World
  let asked: Asked

  beforeEach(async () => {
    world = await createWorld({ mediaVoiceMaxMb: 1 })
    asked = await arjunAsksAppa(world)
  })

  const appaSends = async (file: Bytes, contentType: 'audio/webm' | 'audio/mp4' = 'audio/webm') => {
    const appa = world.browser(asked.linkUrl)
    const { audioId, uploadUrl } = must(await appa('startAnswerUpload', { ...WEBM, contentType }))
    world.upload(uploadUrl, file)
    return appa('answer', { audioId, aiAllowed: true })
  }

  it.each([
    ['a web page', text('<html>hello</html>'), 'file_type_refused'],
    ['a picture', jpeg(), 'file_type_refused'],
    ['another kind of sound', VOICES['audio/ogg']?.() ?? jpeg(), 'file_type_refused'],
    ['far too long', endless(), 'file_too_big'],
  ])('is refused in an answer, and the link still works: %s', async (_what, file, error) => {
    expect(await appaSends(file)).toEqual({ ok: false, error })
    await world.settle()
    await world.tick()
    expect([...world.files.stored]).toEqual([])
    expect(world.ai.calls).toEqual([])

    must(await appaSends(VOICES['audio/webm']?.() ?? file))
    await world.settle()
    await storyIn(asked)
  })

  it('is refused in a question and in a reply', async () => {
    const { arjun, circle, thread } = asked
    const upload = async () => {
      const { audioId, uploadUrl } = must(await arjun('startUpload', WEBM))
      world.upload(uploadUrl, text('<html>hello</html>'))
      return { kind: 'audio', audioId } as const
    }
    const refused = { ok: false, error: 'file_type_refused' }
    const question = { circleId: circle.id, tellerId: appaIn(circle), withoutJoining: true }
    expect(await ask(arjun, { ...question, question: await upload() })).toEqual(refused)
    expect(await arjun('reply', { threadId: thread.id, said: await upload() })).toEqual(refused)
    expect((await world.db.query('select 1 from turn')).rows).toHaveLength(1)
  })

  it('never carries where it was recorded, on a phone that writes that down', async () => {
    must(await appaSends(mp4({ brand: 'M4A ', tracks: ['soun'] }), 'audio/mp4'))
    await world.settle()
    await world.tick()
    // Nobody can count how long this made-up one is, so the look at it holds it.
    await world.db.query(`update safety_check set status = 'fine'`)

    const { url } = must(await asked.arjun('play', { turnId: (await storyIn(asked)).id }))
    const opened = await world.files.open(url)
    expect(hiddenIn(opened?.bytes ?? mp4())).toEqual([])
  })
})
