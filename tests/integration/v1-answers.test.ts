import type { Circle } from '@anvaya/shared'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { asAnAdmin, IDS, testApp, asAppaWithLink, asArjun, V1 } from '../support/api'
import { newPerson, PASSWORD } from '../support/circles'
import { allowAi, catchUp, draftWorld, showsPage } from '../support/letter-drafts'
import { appaTellsAStory, arjunAsksAppa, must, QUESTION } from '../support/people'
import { readingWorld, SHORT } from '../support/readings'
import { answerTo, askedOf, isForAdmins, REQUESTS } from '../support/requests'
import { twoWriters } from '../support/letters'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'
import { markIn, seePostSharing } from '../support/timelines'
import { WEBM } from '../support/made/voices'

/** A promise that somebody else keeps. */
function later(): { promise: Promise<void>; resolve: () => void } {
  let keep: (() => void) | undefined
  const promise = new Promise<void>((resolve) => {
    keep = resolve
  })
  return { promise, resolve: () => keep?.() }
}

type Asker = Pick<World, 'send' | 'cookieOf'>

/** What came back, once its status is the right one. */
async function expects(status: number, answer: Promise<Response> | Response) {
  const response = await answer
  expect(response.status, await response.clone().text()).toBe(status)
  expect(response.headers.get('cache-control')).toBe('no-store')
  return response
}

/** Something new says where it is. There it is shown to whoever made it, and to nobody who isn't signed in. */
async function isWhereItSays(world: Asker, call: Call, name: string, response: Response) {
  const base = `https://api.anvaya.test${V1}`
  const made = (await response.json()) as { id?: string; mediaId?: string; thread?: { id: string } }
  const asked = askedOf(name).path.replaceAll(/:\w+/g, IDS.circle)
  const location = response.headers.get('location') ?? '/nowhere'
  // It is behind /api when live, which our own code doesn't know. So it may only say the way from here.
  expect(location).not.toMatch(/^\/|:/)
  const { href, pathname } = new URL(location, base + asked)
  const id = made.thread?.id ?? made.mediaId ?? made.id ?? '-'
  expect(href).toBe(base + askedOf(REQUESTS[name]?.at ?? '').path.replace(/:\w+/, id))
  const path = pathname.slice(V1.length)
  const shown = await expects(200, world.send('GET', path, { cookie: world.cookieOf(call) }))
  expect(await shown.text()).toContain(id)
  await expects(401, world.send('GET', path, {}))
}

describe('something new', () => {
  let world: World
  let arjun: Call
  let circle: Circle
  beforeEach(async () => {
    world = await createWorld()
    ;({ arjun, circle } = await arjunAsksAppa(world))
  })
  const asks = (name: string, input: object) => answerTo(world, arjun, name, input)

  it.each([
    ['startCircle', () => ({ name: "Amma's side" })],
    ['createPost', () => ({ text: 'Mangoes!', mediaIds: [], happened: null, circleIds: [] })],
    ['createMemory', () => ({ title: 'Mangoes', text: null, happened: null, things: [], circleIds: [] })],
    ['startMedia', () => ({ kind: 'picture', contentType: 'image/jpeg', bytes: 1000 })],
    ['sendLetter', () => ({ circleId: circle.id, to: 'everyone', text: 'Hello', mediaIds: [], sendAs: 'now' })],
    [
      'ask',
      () => {
        const tellerId = circle.members.find(({ joined }) => !joined)?.id
        return { circleId: circle.id, tellerId, question: QUESTION, withoutJoining: false }
      },
    ],
  ])('%s says 201, and where it is', async (name, input) => {
    await isWhereItSays(world, arjun, name, await expects(201, asks(name, input())))
  })

  it('without an address of its own says only 201', async () => {
    const who = { kind: 'new', name: 'Kamala', callName: 'Paati', language: 'ta-IN' }
    const invited = await expects(201, asks('invite', { circleId: circle.id, who }))
    const { linkUrl } = (await invited.clone().json()) as { linkUrl: string }
    expect(linkUrl).toContain('#')
    for (const response of [invited, await expects(201, asks('startUpload', WEBM))]) {
      expect(response.headers.has('location')).toBe(false)
    }
  })
})

it('a reply or a word that is there already is 200, and 201 only the first time', async () => {
  const world = await createWorld()
  const asked = await appaTellsAStory(world)
  await world.settle()
  const upload = must(await asked.arjun('startUpload', WEBM))
  world.upload(upload.uploadUrl)
  const { turns } = must(await asked.arjun('seeThread', { threadId: asked.thread.id }))
  const turnId = turns.find(({ kind }) => kind === 'story')?.id
  for (const [name, input] of [
    ['reply', { threadId: asked.thread.id, said: { kind: 'audio', audioId: upload.audioId } }],
    ['keepWord', { turnId, word: 0 }],
  ] as const) {
    const first = await expects(201, answerTo(world, asked.arjun, name, input))
    const again = await expects(200, answerTo(world, asked.arjun, name, input))
    const { id } = (await first.json()) as { id: string }
    expect(await again.json()).toMatchObject({ id })
  }
})

it('PUT can be said twice, with the same outcome', async () => {
  const world = await createWorld()
  const { arjun, circle, thread } = await appaTellsAStory(world)
  const { turns } = must(await arjun('seeThread', { threadId: thread.id }))
  const { id: postId } = must(await arjun('createPost', { text: 'Hi', mediaIds: [], happened: null, circleIds: [] }))
  const mark = markIn(await seePostSharing(arjun, postId, circle))
  for (const [status, name, input] of [
    [200, 'confirmSpeaker', { turnId: turns.find(({ kind }) => kind === 'story')?.id }],
    [204, 'setConsent', { kind: 'ai_processing', granted: true }],
    [204, 'sharePost', { postId, circleId: circle.id, mark }],
  ] as const) {
    const first = await expects(status, answerTo(world, arjun, name, input))
    const again = await expects(status, answerTo(world, arjun, name, input))
    expect(await again.text(), name).toBe(await first.text())
  }
})

describe('something that is made later', () => {
  it('a letter typed out by AI is 202, and says where to look', async () => {
    const world = await draftWorld()
    const { call } = await newPerson(world, 'Meera')
    await allowAi(call)
    const input = { mediaIds: [await showsPage(world, call)] }
    await isWhereItSays(
      world,
      call,
      'startLetterDraft',
      await expects(202, answerTo(world, call, 'startLetterDraft', input)),
    )
  })

  it('a letter in another language is 202 until it is ready, and then 200', async () => {
    const world = await draftWorld()
    const { arjun, meera, circle } = await twoWriters(world)
    await allowAi(arjun.call)
    const letter = { circleId: circle.id, to: 'everyone', text: 'The mangoes came.', mediaIds: [], sendAs: 'now' }
    const { id } = must(await arjun.call('sendLetter', letter as never))
    const inTamil = () => answerTo(world, meera.call, 'readLetterIn', { letterId: id, language: 'ta-IN' })
    // It has no address: whoever wants to know asks again.
    expect((await expects(202, inTamil())).headers.has('location')).toBe(false)
    await expects(202, inTamil())
    await catchUp(world)
    expect(await (await expects(200, inTamil())).json()).toMatchObject({ status: 'ready' })
  })

  it('a reading is 202 until it is ready, whoever asks, and then 200', async () => {
    const { world, voices, arjun, kamala, circle } = await readingWorld()
    const { promise: untilLater, resolve: finish } = later()
    const input = { circleId: circle.id, what: SHORT, language: 'en-IN', voiceOf: null }
    const ask = (call: Call) => answerTo(world, call, 'askForReading', input)
    voices.whileReading = () => untilLater
    for (const { call } of [{ call: arjun }, kamala]) {
      await isWhereItSays(world, call, 'askForReading', await expects(202, ask(call)))
    }
    finish()
    await world.settle()
    expect(await (await expects(200, ask(arjun))).json()).toMatchObject({ status: 'ready' })
  })
})

describe('how far it is', () => {
  const MADE_OF = {
    askForReading: {
      id: IDS.turn,
      circleId: IDS.circle,
      what: { ...SHORT, title: 'The squirrel' },
      language: 'en-IN',
      voice: { kind: 'standard' },
      madeByAi: true,
      askedBy: null,
      url: null,
      expiresAt: null,
    },
    startLetterDraft: { id: IDS.turn, text: null, media: [], doubtful: [] },
    readLetterIn: { language: 'ta-IN', text: null },
  }
  const INPUTS = {
    askForReading: { what: SHORT, language: 'en-IN', voiceOf: null },
    startLetterDraft: { mediaIds: [IDS.turn] },
    readLetterIn: { language: 'ta-IN' },
  }

  it.each([
    ['askForReading', 'waiting', 202],
    ['askForReading', 'daily_limit', 202],
    ['askForReading', 'failed', 200],
    ['askForReading', 'ready', 200],
    ['startLetterDraft', 'waiting', 202],
    ['startLetterDraft', 'daily_limit', 202],
    ['startLetterDraft', 'failed', 200],
    ['readLetterIn', 'waiting', 202],
    ['readLetterIn', 'daily_limit', 202],
    ['readLetterIn', 'failed', 200],
    ['readLetterIn', 'ready', 200],
  ] as const)('%s while it is %s: %d', async (name, status, expected) => {
    const handler = () => Promise.resolve({ ...MADE_OF[name], status })
    const services = { identify: () => Promise.resolve(asArjun), can: () => Promise.resolve(true) }
    const { send, reported } = testApp({ [name]: handler }, services)
    const { method, path } = askedOf(name)
    const address = path.replace(':language', 'ta-IN').replaceAll(/:\w+/g, IDS.circle)
    const response = await send(method, address, INPUTS[name])
    expect(reported).toEqual([])
    await expects(expected, response)
    expect(response.headers.has('location')).toBe(expected === 202 && name !== 'readLetterIn')
  })
})

describe('done, with nothing to say', () => {
  const quiet = Object.entries(REQUESTS).filter(
    ([, { asks, gives }]) => gives === 204 && /^DELETE (?!\/invitation)/.test(asks),
  )

  it.each(quiet.map(([name]) => name))('%s is 204, and nothing more', async (name) => {
    const { method, path } = askedOf(name)
    const handler = () => Promise.resolve({ done: true as const })
    const who = path.startsWith('/question') ? asAppaWithLink : asArjun
    const services = { identify: () => Promise.resolve(who), can: () => Promise.resolve(true) }
    const { send, reported } = testApp({ [name]: handler }, isForAdmins(name) ? asAnAdmin() : services)
    const address = path.replace(':of', 'circle').replaceAll(/:\w+/g, IDS.circle)
    const response = await expects(204, send(method, address))
    expect(await response.text()).toBe('')
    expect(response.headers.has('content-type')).toBe(false)
    expect(reported).toEqual([])
  })

  it('still ends the session, and really does what was asked', async () => {
    const world = await createWorld()
    const { call } = await newPerson(world, 'Meera')
    const left = await expects(204, answerTo(world, call, 'signOut'))
    expect(left.headers.get('set-cookie')).toContain('Max-Age=0')
    must(await call('signIn', { email: 'meera@example.com', password: PASSWORD }))
    const closed = await expects(204, answerTo(world, call, 'closeAccount', { proof: { password: PASSWORD } }))
    expect([await closed.text(), closed.headers.get('set-cookie')]).toEqual(['', expect.stringContaining('Max-Age=0')])
    expect(await atHome(call)).toEqual({ ok: false, error: 'sign_in_required' })
  })

  it('says the same about a forgotten password, whether or not there is such an account', async () => {
    const world = await createWorld()
    const { call } = await newPerson(world, 'Meera')
    for (const email of ['meera@example.com', 'nobody@example.com']) {
      const response = await expects(204, answerTo(world, call, 'requestPasswordReset', { email }))
      expect(await response.text()).toBe('')
    }
  })
})
