import { UnusableAnswer } from '../chat'
import { AiFailed } from '../ports'

/** Read from the recording itself. Without the right type, Sarvam hears nonsense and still says it finished. */
export function typeOf(recording: ArrayBuffer): string {
  const start = String.fromCharCode(...new Uint8Array(recording.slice(0, 12)))
  if (start.startsWith('\x1a\x45\xdf\xa3')) return 'audio/webm'
  if (start.startsWith('ftyp', 4)) return 'audio/mp4'
  if (start.startsWith('OggS')) return 'audio/ogg'
  if (start.startsWith('RIFF') && start.endsWith('WAVE')) return 'audio/wav'
  // AAC and mp3 begin almost alike. Only the two "layer" bits of the second byte tell them apart.
  if (/^\xff[\xf0\xf1\xf8\xf9]/u.test(start)) return 'audio/aac'
  if (start.startsWith('ID3') || /^\xff[\xe2-\xe7\xf2-\xf7\xfa\xfb]/u.test(start)) return 'audio/mpeg'
  throw new AiFailed('NotARecording', { charged: false, next: 'give_up' })
}

const ENOUGH_TO_TELL = 12

/** Tells what a recording is from its first bytes, and passes all of it on without holding it. Closes it afterwards. */
export async function whileOpen<T>(
  audio: ReadableStream<Uint8Array>,
  work: (sound: { type: string; content: ReadableStream<Uint8Array> }) => Promise<T>,
): Promise<T> {
  const reader = audio.getReader()
  try {
    const begins: number[] = []
    const read: Uint8Array[] = []
    while (begins.length < ENOUGH_TO_TELL) {
      const { done, value } = await reader.read()
      if (done) break
      read.push(value)
      begins.push(...value.subarray(0, ENOUGH_TO_TELL))
    }
    const content = new ReadableStream<Uint8Array>({
      async pull(out) {
        const next = read.shift() ?? (await reader.read()).value
        if (next) out.enqueue(next)
        else out.close()
      },
      cancel: (reason) => reader.cancel(reason),
    })
    return await work({ type: typeOf(Uint8Array.from(begins).buffer), content })
  } finally {
    await reader.cancel().catch(() => undefined)
  }
}

/** How long a WAV lasts. Null when it doesn't say. */
export function secondsOfWav(recording: ArrayBuffer): number | null {
  const view = new DataView(recording)
  let bytesPerSecond = 0
  for (let at = 12; at + 8 <= view.byteLength;) {
    const name = view.getUint32(at)
    const size = view.getUint32(at + 4, true)
    if (name === FMT && at + 20 <= view.byteLength) bytesPerSecond = view.getUint32(at + 16, true)
    // A recorder that writes as it goes can't know the size yet, and claims a huge one.
    if (name === DATA && bytesPerSecond > 0) return Math.min(size, view.byteLength - at - 8) / bytesPerSecond
    at += 8 + size + (size % 2)
  }
  return null
}
const FMT = 0x666d7420
const DATA = 0x64617461

/** Sarvam sends sound as base64. */
export function mp3In(sound: unknown): { audio: ArrayBuffer; contentType: string } {
  if (typeof sound !== 'string' || sound === '') throw new UnusableAnswer()
  return {
    audio: Uint8Array.from(atob(sound), (character) => character.charCodeAt(0)).buffer,
    contentType: 'audio/mpeg',
  }
}
