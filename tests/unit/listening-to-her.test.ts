import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

interface Clip {
  audio: Blob
  contentType: string
}
interface Needs {
  /** Opens the microphone, and gives back how to close it. */
  record: () => Promise<() => Promise<Clip>>
  /** How loud it is now, from 0 to 1. */
  loudness: () => number
  /** Told whenever the screen has to change. */
  changed: (isListening: boolean) => void
  heard: (clip: Clip) => void
}
type CreateListening = (needs: Needs) => { press: () => Promise<void> }

const CLIP = { audio: new Blob(['sound']), contentType: 'audio/webm' }

async function listening(loudness = () => 1) {
  const path = fileURLToPath(new URL('../../web/src/helper/listening.ts', import.meta.url))
  const module = existsSync(path) ? ((await import(path)) as Record<string, unknown>) : {}
  expect(module.createListening, 'createListening in web/src/helper/listening.ts').toBeTypeOf('function')
  const shown: boolean[] = []
  const heard: Clip[] = []
  const microphone = { opened: 0, closed: 0 }
  const button = (module.createListening as CreateListening)({
    record: () => {
      microphone.opened += 1
      return Promise.resolve(() => {
        microphone.closed += 1
        return Promise.resolve(CLIP)
      })
    },
    loudness,
    changed: (isListening) => shown.push(isListening),
    heard: (clip) => heard.push(clip),
  })
  return { button, shown, heard, microphone }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

it('the microphone stays closed until she presses, and closes when she presses again', async () => {
  const { button, shown, heard, microphone } = await listening()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(microphone.opened).toBe(0)
  await button.press()
  expect(shown).toEqual([true])
  await vi.advanceTimersByTimeAsync(5000)
  expect(heard).toEqual([])
  await button.press()
  expect(shown).toEqual([true, false])
  expect(heard).toEqual([CLIP])
  await vi.advanceTimersByTimeAsync(60_000)
  expect(microphone).toEqual({ opened: 1, closed: 1 })
})

it('it stops by itself after 3 seconds of silence, but not while she talks', async () => {
  let loud = 1
  const { button, shown, heard } = await listening(() => loud)
  await button.press()
  await vi.advanceTimersByTimeAsync(10_000)
  loud = 0
  await vi.advanceTimersByTimeAsync(2000)
  expect(shown).toEqual([true])
  await vi.advanceTimersByTimeAsync(2000)
  expect(shown).toEqual([true, false])
  expect(heard).toHaveLength(1)
})

it('it stops before the 30 seconds that Saaras takes, however long she talks', async () => {
  const { button, shown, heard, microphone } = await listening()
  await button.press()
  await vi.advanceTimersByTimeAsync(29_000)
  expect(shown).toEqual([true, false])
  expect(heard).toHaveLength(1)
  expect(microphone).toEqual({ opened: 1, closed: 1 })
})
