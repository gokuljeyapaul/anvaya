import type { Circle } from '@anvaya/shared'
import { expect } from 'vitest'
import type { Call, Result } from '../../web/src/api/client'
import type { FakeAi } from '../../api/src/integrations/fake'
import { newPerson, relativeIn, send, startAlone } from './circles'
import type { Someone } from './circles'
import { sendLetter } from './letters'
import type { LetterWorld } from './letters'
import { VOICES, WEBM } from './made/voices'
import { sends } from './media'
import { ask, must } from './people'
import type { World } from './world'

export interface Understood {
  /** One of news, play, ask, message, stop and unclear. A model may still say anything else. */
  want: string
  /** One of the names it was given, or null. */
  name: string | null
  /** It understood, and the helper has no way to do it. */
  isBeyondIt?: boolean
}
export interface HelperPort {
  /** One short thing somebody said. */
  hear: (input: { audio: Blob; language: string; names: string[] }) => Promise<string>
  understand: (input: { said: string; language: string; names: string[] }) => Promise<Understood>
}
export const HELPER_PRICES = { hearClip: 25, understand: 2 }

/** A helper that hears what a test says it hears. Named "hear" and "understand" in `calls` and `broken`. */
export interface GivenHelper {
  /** What will be heard, in order. */
  words: string[]
  heard: Parameters<HelperPort['hear']>[0][]
  understood: Parameters<HelperPort['understand']>[0][]
  /** Instead of the sensible answer below. */
  answers: ((input: Parameters<HelperPort['understand']>[0]) => Understood) | null
}

/** Without one, it is as HELPER=off leaves it. */
export function giveHelper(ai: FakeAi, isThere = true): GivenHelper {
  const given: GivenHelper = { words: [], heard: [], understood: [], answers: null }
  const answer = <T>(name: string, value: () => T): Promise<T> => {
    ai.calls.push(name)
    return ai.broken.has(name) ? Promise.reject(new Error(`${name} is down: உன் பல்`)) : Promise.resolve(value())
  }
  const helper: HelperPort = {
    hear: (input) => {
      given.heard.push(input)
      return answer('hear', () => given.words.shift() ?? '')
    },
    understand: (input) => {
      given.understood.push(input)
      return answer('understand', () => (given.answers ?? sensibly)(input))
    },
  }
  Object.assign(ai, { helper: isThere ? helper : null })
  Object.assign(ai.prices, HELPER_PRICES)
  return given
}

const WANTS: [RegExp, string][] = [
  [/\bnew\b/i, 'news'],
  [/play/i, 'play'],
  [/question/i, 'ask'],
  [/message|letter/i, 'message'],
  [/stop/i, 'stop'],
]
function sensibly({ said, names }: { said: string; names: string[] }): Understood {
  const want = WANTS.find(([words]) => words.test(said))?.[1] ?? 'unclear'
  return { want, name: names.find((name) => said.includes(name)) ?? null }
}

export interface Reply {
  /** What the helper says, for the screen. */
  says: string
  /** The same, spoken, as base64. Null when nobody could read it aloud. */
  speech: string | null
  /** What it waits for. `nothing` when the conversation is over. */
  wants: 'words' | 'recording' | 'choice' | 'yes' | 'nothing'
  choices: { personId: string; name: string; circleName: string }[]
  /** What will be sent after a yes. */
  pending: { id: string; kind: 'question' | 'letter'; to: string } | null
  news: Item[]
  /** What the page should open now, as if she had tapped it. */
  open: Item | null
}
export interface Item {
  kind: 'question' | 'story' | 'reply' | 'letter'
  /** Of the turn or the letter. */
  id: string
  from: string | null
}
export interface Started extends Reply {
  conversationId: string
  endsAt: string
}
export type Turn =
  | { kind: 'said'; audioId: string; pendingId: string | null }
  | { kind: 'recording'; audioId: string }
  | { kind: 'choice'; personId: string }
  | { kind: 'tap'; pendingId: string; yes: boolean }

export const seeHelper = (call: Call) => send<{ isThere: boolean }>(call, 'seeHelper', {})
export const startHelper = (call: Call) => send<Started>(call, 'startHelper', {})
export const tellHelper = (call: Call, conversationId: string, turn: Turn) =>
  send<Reply>(call, 'tellHelper', { conversationId, turn })
export const endHelper = (call: Call, conversationId: string) => send<object>(call, 'endHelper', { conversationId })

export const allowsAi = async (call: Call, granted = true) =>
  must(await call('setConsent', { kind: 'ai_processing', granted }))

/** The short sound of somebody saying something to the helper. */
export async function clip(world: World, call: Call): Promise<string> {
  const { audioId, uploadUrl } = must(await call('startUpload', WEBM))
  world.upload(uploadUrl)
  return audioId
}
export const records = (world: World, call: Call) =>
  sends(world, call, VOICES['audio/wav']?.() ?? new Uint8Array(), { kind: 'voice', contentType: 'audio/wav' })

/** Presses the button, and then talks. What waits for a yes is remembered, as the page does. */
export async function talksToHelper(world: World, call: Call) {
  const started = must(await startHelper(call))
  const { conversationId } = started
  let pendingId: string | null = null
  const tell = async (turn: Turn): Promise<Result<Reply>> => {
    const told = await tellHelper(call, conversationId, turn)
    if (told.ok) pendingId = told.data.pending?.id ?? null
    return told
  }
  const trySaying = async (words: string) => {
    world.helper.words.push(words)
    return tell({ kind: 'said', audioId: await clip(world, call), pendingId })
  }
  return {
    started,
    conversationId,
    tell,
    trySaying,
    says: async (words: string) => must(await trySaying(words)),
    records: async () => must(await tell({ kind: 'recording', audioId: await records(world, call) })),
  }
}
export type Talk = Awaited<ReturnType<typeof talksToHelper>>

export interface Household {
  arjun: Someone
  meera: Someone
  /** She allowed AI, and finds screens hard. */
  paati: Someone
  circle: Circle
}

export async function household(world: World): Promise<Household> {
  const arjun = await newPerson(world, 'Arjun')
  const circle = must(await startAlone(arjun.call, 'Raman family'))
  const meera = await relativeIn(world, circle, 'Meera')
  const paati = await relativeIn(world, circle, 'Kamala')
  await allowsAi(paati.call)
  return { arjun, meera, paati, circle }
}

export async function asksHer({ arjun, paati, circle }: Household, text = 'Did you grow mangoes?') {
  const input = { circleId: circle.id, tellerId: paati.id, question: { kind: 'text' as const, text } }
  const { thread } = must(await ask(arjun.call, { ...input, withoutJoining: false }))
  return thread.turns[0]?.id ?? ''
}

/** A letter in somebody's own voice. */
export async function voiceLetter(world: LetterWorld, from: Someone, to: Someone, circle: Circle) {
  const mediaIds = [await records(world, from.call)]
  return must(await sendLetter(from.call, circle, { to: { personId: to.id }, mediaIds })).id
}

/** The id of what waits for her yes. */
export function waitingIn({ pending }: Reply): string {
  expect(pending, 'what waits for her yes').not.toBeNull()
  return pending?.id ?? ''
}

/** Up to where she is asked for her yes. */
export async function readyToSend(world: World, talk: Talk, words = 'Send a message to Arjun'): Promise<Reply> {
  await talk.says(words)
  return talk.records()
}

/** Someone else's name, changed without asking them. */
export const isCalled = (world: World, { id }: Someone, name: string) =>
  world.db.query('update person set name = $2 where id = $1', [id, name])

/** What talking itself may change. How often somebody talked today belongs in `helper_day`. */
export const EVERYTHING_BUT = [
  'helper_conversation',
  'helper_day',
  'media',
  'upload_day',
  'spending',
  'spending_share',
  'file_to_delete',
  'event',
  'job',
  'files',
]
