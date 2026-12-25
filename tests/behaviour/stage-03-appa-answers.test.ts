import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { createOutbox } from '../../web/src/recording/outbox'
import { createMemoryDrafts } from '../support/drafts'
import { appaAnswers, arjunAsksAppa, must, appaIn } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { WEBM } from '../support/made/voices'

const STORY = new Blob(['the tooth story'])
const UNUSABLE = { ok: false, error: 'link_unusable' }

describe('3. Appa answers', () => {
  let world: World

  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  const stories = async () =>
    (await world.db.query(`select author_id, audio_path, speaker_confirmed_by from turn where kind = 'story'`)).rows

  it('3.1 Appa can send his first story without signing in.', async () => {
    const { circle, linkUrl } = await arjunAsksAppa(world)

    const audioId = await appaAnswers(world, linkUrl)

    expect(await stories()).toEqual([
      { author_id: appaIn(circle), audio_path: `${appaIn(circle)}/${audioId}/clean`, speaker_confirmed_by: null },
    ])
    const { rows } = await world.db.query('select login_id from person where id = $1', [appaIn(circle)])
    expect(rows).toEqual([{ login_id: null }])
  })

  it('3.2 That link lets him answer once and see nothing else.', async () => {
    const { linkUrl } = await arjunAsksAppa(world)
    const appa = world.browser(linkUrl)
    const spare = must(await appa('startAnswerUpload', WEBM))
    world.upload(spare.uploadUrl)

    await appaAnswers(world, linkUrl)

    expect(await appa('answer', { audioId: spare.audioId, aiAllowed: false })).toEqual(UNUSABLE)
    expect(await appa('startAnswerUpload', WEBM)).toEqual(UNUSABLE)
    expect(await appa('seeQuestion', {})).toEqual(UNUSABLE)
    expect(await stories()).toHaveLength(1)
  })

  it("3.3 If the connection drops, his recording isn't lost.", async () => {
    const { linkUrl } = await arjunAsksAppa(world)
    const phone = createMemoryDrafts()
    const online = world.browser(linkUrl)
    const offline: Call = () => Promise.resolve({ ok: false, error: 'offline' })

    await createOutbox('story', phone, offline, world.put).keep({
      recording: STORY,
      contentType: 'audio/webm',
      aiAllowed: false,
    })
    expect(await createOutbox('story', phone, offline, world.put).deliver()).toBe('waiting')
    expect(phone.drafts.get('story')?.recording).toBe(STORY)

    const brokenUpload = () => Promise.resolve(false)
    expect(await createOutbox('story', phone, online, brokenUpload).deliver()).toBe('waiting')
    expect(phone.drafts.get('story')?.recording).toBe(STORY)

    // The story arrives, but the phone never hears back.
    const replyLost: Call = async (name, input) => {
      const result = await online(name, input)
      return name === 'answer' ? { ok: false, error: 'offline' } : result
    }
    expect(await createOutbox('story', phone, replyLost, world.put).deliver()).toBe('waiting')
    expect(await stories()).toHaveLength(1)

    // He opens the page again.
    expect(await createOutbox('story', phone, online, world.put).deliver()).toBe('sent')
    expect(await stories()).toHaveLength(1)
    expect(phone.drafts.size).toBe(0)
  })
})
