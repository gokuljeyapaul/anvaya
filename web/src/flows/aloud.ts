import type { Circle, CircleId, Language, Member, Named, PersonId } from '@anvaya/shared'
import type { Profile, Reading, ReadingId, Tale } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold, madeOf } from './held'
import type { Flow } from './held'
import type { Kept } from './looking'
import { createPage, quietWithout, troubleWith } from './page'
import type { PageState, PageTrouble } from './page'
import { createPlayer, whyNoSound } from './player'
import type { PlayerState, Sound } from './player'
import { together } from './together'

export interface AloudItem {
  /** Always say that AI made it, and at `copied` whose voice that is, and that it is no recording of them. */
  reading: Reading
  /** They asked for it, or it is in their voice. */
  mayDelete: boolean
}

export type AloudDoing =
  | { is: 'nothing' | 'working' }
  /** `inStandard`: they wanted somebody's voice, and it isn't lent here any more. Say that it is the standard one. */
  | { is: 'asked'; readingId: ReadingId; inStandard: boolean }
  | { is: 'refused'; why: PageTrouble }

export interface AloudPage {
  me: Profile
  circle: Circle
  /** What stands on our shelf. Nobody can write words for a voice to say. */
  tales: Tale[]
  /** Who lent their voice here, as far as this person may know. Never hint at anybody else. */
  voices: Named[]
  /** The last one asked for first. */
  readings: AloudItem[]
  /** They took a place that was kept for them. Ask "Is this really Paati?" before their voice could be offered. */
  toConfirm: Member[]
  doing: AloudDoing
  /** `what` is the id of the reading. */
  sound: PlayerState
}

export interface Wanted {
  taleId: string
  language: Language
  /** One of `voices`, or null for the standard voice. */
  voiceOf: PersonId | null
}

export interface AloudFlow extends Flow<PageState<AloudPage>> {
  open: () => Promise<void>
  close: () => void
  /** Whoever asks for the same gets the one there is. */
  ask: (wanted: Wanted) => Promise<void>
  play: (readingId: ReadingId) => Promise<void>
  quiet: () => void
  remove: (readingId: ReadingId) => Promise<void>
  /** Nobody else is told what they say. */
  isThem: (personId: PersonId, yes: boolean) => Promise<void>
  kept: Kept
}

interface AloudNeeds {
  call: Call
  circleId: CircleId
  sound: () => Sound
  everyMs: number
}

const READ_SOON_MS = 3000
const MOST_READINGS = 50

/** Stories read aloud for a circle, in a voice that somebody lent, or in the standard one. */
export function createAloud({ call, circleId, sound, everyMs }: AloudNeeds): AloudFlow {
  const player = createPlayer(sound)
  const doing = hold<AloudDoing>({ is: 'nothing' })

  const page = createPage(
    async () => {
      const all = await together(
        ...[call('seeProfile', {}), call('seeCircle', { circleId }), call('seeTales', {})],
        ...[call('seeVoices', { circleId }), call('seeReadings', { circleId, limit: MOST_READINGS })],
      )
      if (!all.ok) return all
      const [me, circle, tales, voices, readings] = all.data
      const toConfirm = circle.members.filter(
        ({ joined, confirmed }) => joined && (confirmed === 'invited' || confirmed === 'waiting'),
      )
      const items = readings.items.map((reading) => ({ reading, mayDelete: isTheirs(reading, me.id) }))
      return {
        ok: true,
        data: { me, circle, tales: tales.items, voices: voices.items, readings: items, toConfirm },
      }
    },
    ({ readings }) => (readings.some(({ reading }) => reading.status === 'waiting') ? READ_SOON_MS : everyMs),
  )
  // Its voice was taken back, so it is quiet at once.
  quietWithout(page, player, ({ readings }, what) => readings.some(({ reading }) => reading.id === what))
  const state = madeOf([page, player, doing], (): PageState<AloudPage> => {
    const now = page.now()
    if (now.show !== 'ready') return now
    return { show: 'ready', data: { ...now.data, doing: doing.now(), sound: player.now() } }
  })

  /** What is shown afterwards is what the backend has. */
  async function does<T>(what: () => Promise<Result<T>>, done: (data: T) => AloudDoing): Promise<void> {
    if (doing.now().is === 'working') return
    doing.set({ is: 'working' })
    const result = await what()
    if (result.ok) await page.open()
    doing.set(result.ok ? done(result.data) : { is: 'refused', why: troubleWith(result.error) })
  }
  const nothing = (): AloudDoing => ({ is: 'nothing' })

  return {
    ...{ now: state.now, watch: state.watch, open: page.open, quiet: player.stop, kept: page.kept },
    close() {
      page.close()
      player.stop()
    },
    ask: ({ taleId, language, voiceOf }) =>
      does(
        () => call('askForReading', { circleId, what: { kind: 'tale', taleId }, language, voiceOf }),
        ({ id, voice }) => ({
          ...{ is: 'asked', readingId: id },
          inStandard: voiceOf !== null && voice.kind === 'standard',
        }),
      ),
    async play(readingId) {
      await player.play(readingId, async () => {
        const seen = await call('seeReading', { readingId })
        if (!seen.ok) return { why: whyNoSound(seen.error) }
        const { url, status } = seen.data
        return url === null ? { why: status === 'failed' ? 'failed' : 'still_working' } : { url }
      })
    },
    remove: (readingId) => does(() => call('deleteReading', { readingId }), nothing),
    isThem: (personId, isThem) => does(() => call('changeRelationship', { circleId, personId, isThem }), nothing),
  }
}

const isTheirs = ({ askedBy, voice }: Reading, me: PersonId): boolean =>
  askedBy?.personId === me || (voice.kind === 'copied' && voice.person.personId === me)
