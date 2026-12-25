import { readAll, textAt, Unclean } from './bytes'
import type { Bytes, Upload } from './bytes'
import { changing } from './changes'
import { sourceOf } from './ebml'
import { cleanJpeg } from './jpeg'
import { planMp4 } from './mp4'
import { cleanPng } from './png'
import { cleanWebm, packed } from './webm'
import { cleanWebp } from './webp'
import { cleanWav } from './wav'

export { Unclean } from './bytes'
export type { Bytes, Upload } from './bytes'

export interface Cleaned {
  bytes: number
  content: ReadableStream<Bytes>
}

const PICTURES: Partial<Record<string, (file: Bytes) => Bytes | Promise<Bytes>>> = {
  'image/jpeg': cleanJpeg,
  'image/png': cleanPng,
  'image/webp': cleanWebp,
}
const FIRST_BYTES = 64

/** Whether a file really is what it was said to be, from how it begins. */
export async function isReally(contentType: string, file: Upload): Promise<boolean> {
  const head = await readAll(await file.read(0, Math.min(file.size, FIRST_BYTES)))
  if (head.length < 12) return false
  return BEGINS[contentType]?.(textAt(head, 0, head.length)) ?? false
}

const isWebm = (head: string) => head.startsWith('\x1a\x45\xdf\xa3') && head.includes('webm')
const isMp4 = (head: string) => head.slice(4, 8) === 'ftyp' && head.slice(8, 12) !== 'qt  '
const BEGINS: Partial<Record<string, (head: string) => boolean>> = {
  'image/jpeg': (head) => head.startsWith('\xff\xd8\xff'),
  'image/png': (head) => head.startsWith('\x89PNG\r\n\x1a\n'),
  'image/webp': (head) => /^RIFF.{4}WEBP/s.test(head),
  'video/mp4': isMp4,
  'audio/mp4': isMp4,
  'video/quicktime': (head) => head.slice(4, 12) === 'ftypqt  ',
  'video/webm': isWebm,
  'audio/webm': isWebm,
  'audio/ogg': (head) => head.startsWith('OggS'),
  // Either a list of titles, or straight into the first piece of sound.
  'audio/mpeg': (head) => head.startsWith('ID3') || /^\xff[\xe2-\xe7\xf2-\xf7\xfa-\xff]/.test(head),
  'audio/wav': (head) => /^RIFF.{4}WAVE/s.test(head),
}

/** Throws `Unclean` when a voice in an MP4 could not be cleaned later. Reads only its index. */
export async function checkVoice(file: Upload): Promise<void> {
  await planMp4(file, 'voice')
}

/**
 * A copy without the place, the time, the device or anyone's name. Pictures are small enough to hold in memory.
 * Films and voices stream past, and may still throw `Unclean` halfway.
 */
export async function clean(contentType: string, file: Upload): Promise<Cleaned> {
  const picture = PICTURES[contentType]
  if (picture) {
    const bytes = await picture(await readAll(await file.read(0, file.size)))
    return { bytes: bytes.length, content: new Blob([bytes]).stream() }
  }
  if (contentType === 'video/webm') {
    return { bytes: file.size, content: streamOf(webm(file)) }
  }
  if (!/^(?:video|audio)\/(?:mp4|quicktime)$/.test(contentType)) throw new Unclean()
  const changes = await planMp4(file, contentType === 'audio/mp4' ? 'voice' : 'video')
  return { bytes: file.size, content: (await file.read(0, file.size)).pipeThrough(changing(changes, file.size)) }
}

/** Somebody's voice, to be copied. Only a WAV of the right length will do. */
export async function cleanSample(file: Upload): Promise<Cleaned> {
  const bytes = cleanWav(await readAll(await file.read(0, file.size)), SAMPLE_SECONDS)
  return { bytes: bytes.length, content: new Blob([bytes]).stream() }
}
/** Any shorter doesn't sound like them. Sarvam takes no longer ones. */
const SAMPLE_SECONDS = { least: 3, most: 15 }

async function* webm(file: Upload): AsyncGenerator<Bytes, undefined> {
  const source = sourceOf(await file.read(0, file.size))
  try {
    yield* packed(cleanWebm(source, file.size))
  } finally {
    await source.close()
  }
}

function streamOf(pieces: AsyncGenerator<Bytes, undefined>): ReadableStream<Bytes> {
  return new ReadableStream({
    async pull(out) {
      const next = await pieces.next()
      if (next.done) out.close()
      else out.enqueue(next.value)
    },
    async cancel() {
      await pieces.return(undefined)
    },
  })
}
