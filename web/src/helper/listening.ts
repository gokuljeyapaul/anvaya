import type { Recording } from '../recording/microphone'

export interface ListeningNeeds {
  /** Opens the microphone, and gives back how to close it. */
  record: () => Promise<() => Promise<Recording>>
  /** How loud it is now, from 0 to 1. */
  loudness: () => number
  /** Told whenever the screen has to change. */
  changed: (isListening: boolean) => void
  heard: (clip: Recording) => void
}

const LOOK_EVERY_MS = 200
const SILENCE_MS = 3000
/** Saaras takes 30 seconds at once. */
const LONGEST_MS = 28_000
/** Quieter than this is a room with nobody talking. */
const QUIET = 0.05

/** The helper's button. The microphone is open only between two presses, and closes by itself after a silence. */
export function createListening({ record, loudness, changed, heard }: ListeningNeeds) {
  let isOpening = false
  let stop: (() => Promise<void>) | null = null

  async function start(): Promise<void> {
    isOpening = true
    try {
      const close = await record()
      let listened = 0
      let quiet = 0
      const looking = setInterval(() => {
        listened += LOOK_EVERY_MS
        quiet = loudness() < QUIET ? quiet + LOOK_EVERY_MS : 0
        if (quiet >= SILENCE_MS || listened >= LONGEST_MS) void stop?.()
      }, LOOK_EVERY_MS)
      stop = async () => {
        stop = null
        clearInterval(looking)
        const clip = await close().finally(() => {
          changed(false)
        })
        heard(clip)
      }
      changed(true)
    } finally {
      isOpening = false
    }
  }

  return {
    /** Starts listening, or stops. Throws when the microphone is not allowed. */
    async press(): Promise<void> {
      if (stop) await stop()
      else if (!isOpening) await start()
    },
  }
}
