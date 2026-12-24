import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createOutbox } from '../../web/src/recording/outbox'
import { createMemoryDrafts } from '../support/drafts'
import { arjunAsksAppa, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const STORY = new Blob(['the tooth story'])

describe('answering', () => {
  let world: World

  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('does not use up the link when the recording never arrived', async () => {
    const { linkUrl } = await arjunAsksAppa(world)
    const appa = world.browser(linkUrl)
    const { audioId, uploadUrl } = must(await appa('startAnswerUpload', { contentType: 'audio/webm' }))

    expect(await appa('answer', { audioId, aiAllowed: false })).toEqual({ ok: false, error: 'invalid_request' })

    world.upload(uploadUrl)
    must(await appa('answer', { audioId, aiAllowed: false }))
  })

  it('keeps one story when two answers arrive together', async () => {
    const { linkUrl } = await arjunAsksAppa(world)
    const appa = world.browser(linkUrl)
    const send = async () => {
      const { audioId, uploadUrl } = must(await appa('startAnswerUpload', { contentType: 'audio/webm' }))
      world.upload(uploadUrl)
      return audioId
    }
    const [first, second] = [await send(), await send()]

    const results = await Promise.all([
      appa('answer', { audioId: first, aiAllowed: false }),
      appa('answer', { audioId: second, aiAllowed: false }),
    ])

    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect((await world.db.query(`select 1 from turn where kind = 'story'`)).rows).toHaveLength(1)
  })

  it('stops confirming a story once the link is cancelled', async () => {
    const { arjun, thread, linkUrl } = await arjunAsksAppa(world)
    const appa = world.browser(linkUrl)
    const { audioId, uploadUrl } = must(await appa('startAnswerUpload', { contentType: 'audio/webm' }))
    world.upload(uploadUrl)
    must(await appa('answer', { audioId, aiAllowed: false }))
    must(await arjun('cancelLink', { threadId: thread.id }))

    expect(await appa('answer', { audioId, aiAllowed: false })).toEqual({ ok: false, error: 'link_unusable' })
  })

  it('keeps the recording on the phone when the link has been cancelled', async () => {
    const { arjun, thread, linkUrl } = await arjunAsksAppa(world)
    must(await arjun('cancelLink', { threadId: thread.id }))
    const phone = createMemoryDrafts()
    const outbox = createOutbox('story', phone, world.browser(linkUrl), world.put)
    await outbox.keep({ recording: STORY, contentType: 'audio/webm', aiAllowed: false })

    expect(await outbox.deliver()).toBe('refused')
    expect(phone.drafts.get('story')?.recording).toBe(STORY)
  })

  it('has nothing to send when nothing was recorded', async () => {
    const outbox = createOutbox('story', createMemoryDrafts(), world.browser(), world.put)
    expect(await outbox.deliver()).toBe('nothing_to_send')
  })
})
