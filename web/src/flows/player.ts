import type { TurnId } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import type { Refused } from './page'
import { untilReady } from './until-ready'

/** What we need from an <audio> element. */
export interface Sound {
  src: string
  currentTime: number
  /** In seconds. NaN or infinite while nobody knows. */
  duration?: number
  onended: ((event: Event) => unknown) | null
  onerror: ((event: Event) => unknown) | null
  play: () => Promise<void>
  pause: () => void
}

/** `still_working`: it is being made ready, and that took too long to wait for. `tap_again`: this phone plays only right after a tap. */
export type PlayTrouble = 'offline' | 'still_working' | 'tap_again' | 'failed'

/** `what` is the name that `play` was given. */
export type PlayerState =
  | { is: 'quiet' }
  /** `gettingReady`: say so calmly. It is tried again by itself, and plays once it is ready. */
  | { is: 'loading'; what: string; gettingReady?: true }
  /** `ofMs` is how long it is, once that is known. */
  | { is: 'playing'; what: string; atMs: number; ofMs?: number }
  | { is: 'failed'; what: string; why: PlayTrouble }

/** What was said in a conversation. */
export const voiceOf = (call: Call, turnId: TurnId) => async (): Promise<Address> => {
  const address = await call('play', { turnId })
  return address.ok ? { url: address.data.url } : { why: whyNoSound(address.error) }
}

export type Address = { url: string } | { why: PlayTrouble }
/** An address, a recording on this phone, or how to ask for an address. Those last for minutes, so ask for each play. */
export type Source = string | Blob | (() => Promise<Address>)
export type Played = 'ended' | 'stopped' | 'failed'

export interface Player extends Flow<PlayerState> {
  /** Only one thing plays at a time. Comes back when it has ended, or something else began. */
  play: (what: string, source: Source) => Promise<Played>
  stop: () => void
  /** For something that is gone: its address goes too. */
  forget: () => void
}

const WHY: Partial<Record<Refused, PlayTrouble>> = { offline: 'offline', still_working: 'still_working' }
export const whyNoSound = (error: Refused): PlayTrouble => WHY[error] ?? 'failed'

const LOOK_EVERY_MS = 100

const lengthOf = ({ duration }: Sound) =>
  duration !== undefined && Number.isFinite(duration) && duration > 0 ? { ofMs: Math.round(duration * 1000) } : {}

export function createPlayer(newSound: () => Sound): Player {
  const state = hold<PlayerState>({ is: 'quiet' })
  let sound: Sound | null = null
  let finish: ((played: Played, next: PlayerState) => void) | null = null
  /** Loaded, and waiting for the tap that this phone wants. */
  let ready: { what: string; url: string } | null = null

  const stop = () => finish?.('stopped', { is: 'quiet' })

  function play(what: string, source: Source): Promise<Played> {
    stop()
    // The same one each time: once a phone has let it play, it goes on letting it.
    const speaker = (sound ??= newSound())
    let timer: ReturnType<typeof setInterval> | undefined
    let made: string | null = null

    return new Promise((resolve) => {
      const end = (played: Played, next: PlayerState) => {
        if (finish !== end) return
        finish = null
        clearInterval(timer)
        speaker.pause()
        speaker.onended = speaker.onerror = null
        if (made) URL.revokeObjectURL(made)
        state.set(next)
        resolve(played)
      }
      finish = end
      const fail = (why: PlayTrouble) => {
        end('failed', { is: 'failed', what, why })
      }

      const begin = (url: string) => {
        if (finish !== end) return
        speaker.src = url
        speaker.onended = () => {
          end('ended', { is: 'quiet' })
        }
        speaker.onerror = () => {
          fail('failed')
        }
        const look = () => {
          state.set({ is: 'playing', what, atMs: Math.round(speaker.currentTime * 1000), ...lengthOf(speaker) })
        }
        speaker.play().then(
          () => {
            if (finish !== end) return
            look()
            timer = setInterval(look, LOOK_EVERY_MS)
          },
          (error: unknown) => {
            const wantsTap = error instanceof DOMException && error.name === 'NotAllowedError'
            if (wantsTap && !made) ready = { what, url }
            fail(wantsTap ? 'tap_again' : 'failed')
          },
        )
      }

      state.set({ is: 'loading', what })
      const waiting = ready?.what === what ? ready.url : null
      ready = null
      if (waiting) begin(waiting)
      else if (typeof source === 'string') begin(source)
      else if (source instanceof Blob) begin((made = URL.createObjectURL(source)))
      else {
        void untilReady(source, {
          isNotYet: (address) => 'why' in address && address.why === 'still_working',
          goesOn: () => finish === end,
          notYet: () => {
            state.set({ is: 'loading', what, gettingReady: true })
          },
        }).then((address) => {
          if (address && 'url' in address) begin(address.url)
          else if (address) fail(address.why)
        })
      }
    })
  }

  function forget(): void {
    stop()
    ready = null
    if (sound) sound.src = ''
    state.set({ is: 'quiet' })
  }

  return { now: state.now, watch: state.watch, play, stop, forget }
}
