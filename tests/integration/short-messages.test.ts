import { expect, it } from 'vitest'
import { safetyLimitsIn, withSafetyLimits } from '../../api/src/safety-settings'
import { allowsAi } from '../support/helper'
import { sendLetter } from '../support/letters'
import { mp4 } from '../support/made/mp4'
import { SPOKEN } from '../support/made/sound'
import { wav } from '../support/made/wav'
import { sends } from '../support/media'
import { createMemory } from '../support/memories'
import { appaJoins, arjunAsksAppa, ask, must, QUESTION, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { safeFamily } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { recordsFor } from '../support/sounds'
import { changePost, createPost, seePost, sharePost } from '../support/timelines'
import type { Call, Result } from '../../web/src/api/client'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const SHORT = { messageMostSeconds: 60, storyMostSeconds: 300 }
const TOO_LONG = { ok: false, error: 'too_long_to_share' }
const VOICE = { kind: 'voice', contentType: 'audio/wav' } as const
const FILM = { kind: 'video', contentType: 'video/mp4' } as const

const voice = ({ world, arjun }: SafeFamily, seconds: number) => sends(world, arjun.call, wav(seconds), VOICE)
const film = ({ world, arjun }: SafeFamily, seconds: number) =>
  sends(world, arjun.call, mp4({ lasts: [seconds * 1000, 1000] }), FILM)

/** In seconds, though a made sound goes by minutes. */
const says = async (world: World, call: Call, seconds: number) =>
  ({ kind: 'audio', audioId: await recordsFor(world, call, { minutes: seconds / 60 }) }) as never

async function tells(world: World, { linkUrl }: Asked, seconds: number, aiAllowed: boolean) {
  const file = SPOKEN['audio/webm']({ minutes: seconds / 60 })
  const appa = world.browser(linkUrl)
  const { audioId, uploadUrl } = must(
    await appa('startAnswerUpload', { contentType: 'audio/webm', bytes: file.length }),
  )
  world.upload(uploadUrl, file)
  must(await appa('answer', { audioId, aiAllowed }))
  await world.settle()
}

it.each([
  ['voice', voice],
  ['film', film],
])('a post or letter with a %s of up to a minute is sent, and a longer one is refused and kept', async (_, records) => {
  const family = await safeFamily(SHORT)
  const { arjun, meera, circle } = family
  const post = (id: string): Promise<Result<object>> =>
    createPost(arjun.call, { text: null, mediaIds: [id], circleIds: [circle.id] })
  const letter = (id: string): Promise<Result<object>> =>
    sendLetter(arjun.call, circle, { to: { personId: meera.id }, mediaIds: [id] })
  for (const share of [post, letter]) {
    // Phones count a little differently.
    must(await share(await records(family, 62)))
    const long = await records(family, 63)
    expect(await share(long)).toEqual(TOO_LONG)
    family.world.change({ messageMostSeconds: 90 })
    must(await share(long))
    family.world.change(SHORT)
  }
})

it('a post that was only for oneself is measured when it is shared, and a memory as before', async () => {
  const family = await safeFamily(SHORT)
  const { arjun, circle } = family
  const long = await voice(family, 120)
  const { id } = must(await createPost(arjun.call, { text: null, mediaIds: [long], circleIds: [] }))
  expect(await sharePost(arjun.call, id, circle)).toEqual(TOO_LONG)
  const things = [{ kind: 'media', id: await voice(family, 120) }]
  must(await createMemory(arjun.call, { title: 'The well', things, circleIds: [circle.id] }))
})

it('what others hear already stays when the limit goes down, and its words can still change', async () => {
  const family = await safeFamily({ ...SHORT, messageMostSeconds: 90 })
  const { world, arjun, meera, circle } = family
  const mediaIds = [await voice(family, 80)]
  const { id } = must(await createPost(arjun.call, { text: 'The wel', mediaIds, circleIds: [circle.id] }))
  world.change(SHORT)
  must(await changePost(arjun.call, id, { text: 'The well' }))
  await world.settle()
  expect(must(await seePost(meera.call, id)).text).toBe('The well')
})

it.each([
  ['with short times', { lasts: [2 ** 32 - 2, 1] as const }],
  ['with long times', { lasts: [2 ** 52, 1] as const, long: true }],
])('a film %s that says it lasts for ages arrives, and is simply too long to share', async (_, says) => {
  const { world, arjun, circle } = await safeFamily(SHORT)
  const mediaIds = [await sends(world, arjun.call, mp4(says), FILM)]
  expect(await createPost(arjun.call, { text: null, mediaIds, circleIds: [circle.id] })).toEqual(TOO_LONG)
  expect(world.problems).toEqual([])
})

it('a question or a reply is refused in the same way, and the same recording can still be sent', async () => {
  const { world, arjun, meera, circle } = await safeFamily(SHORT)
  const asks = (question: never) =>
    ask(arjun.call, { circleId: circle.id, tellerId: meera.id, question, withoutJoining: false })
  const question = await says(world, arjun.call, 63)
  expect(await asks(question)).toEqual(TOO_LONG)
  world.change({ messageMostSeconds: 90 })
  must(await asks(question))
  world.change(SHORT)

  const { thread } = must(await asks(await says(world, arjun.call, 61)))
  must(await meera.call('reply', { threadId: thread.id, said: { kind: 'text', text: 'You fell into it.' } }))
  await world.settle()
  const said = await says(world, arjun.call, 63)
  expect(await arjun.call('reply', { threadId: thread.id, said })).toEqual(TOO_LONG)
  must(await arjun.call('reply', { threadId: thread.id, said: await says(world, arjun.call, 61) }))
})

it.each([true, false])(
  'a story that is too long is kept, and opens once more is allowed (AI: %s)',
  async (aiAllowed) => {
    const world = await createWorld(SHORT)
    const asked = await arjunAsksAppa(world)
    await tells(world, asked, 303, aiAllowed)
    await expect(storyIn(asked)).rejects.toThrow('no story')

    const appa = await appaJoins(world, asked)
    const story = await storyIn({ ...asked, arjun: appa })
    expect(story).toMatchObject({ check: { status: 'too_long', about: null } })
    must(await appa('play', { turnId: story.id }))

    world.change({ storyMostSeconds: 400 })
    await world.db.query(`update safety_check set next_try_at = now()`)
    await world.tick()
    must(await asked.arjun('play', { turnId: (await storyIn(asked)).id }))
  },
)

it('a story of five minutes is heard, also as the first answer of somebody with an account', async () => {
  const { world, arjun, meera, circle } = await safeFamily(SHORT)
  const asked = { circleId: circle.id, tellerId: meera.id as never, question: QUESTION, withoutJoining: false }
  const { thread } = must(await ask(arjun.call, asked))
  await allowsAi(meera.call)
  const story = must(await meera.call('reply', { threadId: thread.id, said: await says(world, meera.call, 301) }))
  await world.settle()
  must(await arjun.call('play', { turnId: story.id }))
})

it('a message has a minute and a story five, unless a setting says otherwise', () => {
  expect(withSafetyLimits({})).toMatchObject(SHORT)
  expect(safetyLimitsIn({})).toMatchObject(SHORT)
  const longer = { MESSAGE_MOST_SECONDS: '120', STORY_MOST_SECONDS: '600' }
  expect(safetyLimitsIn(longer)).toMatchObject({ messageMostSeconds: 120, storyMostSeconds: 600 })
})

it('every screen can ask how long a recording may be, also without an account', async () => {
  const world = await createWorld(SHORT)
  expect(must(await world.browser()('seeLimits', {}))).toEqual({
    messageSeconds: 60,
    storySeconds: 300,
    newPasswordByEmail: true,
  })
})
