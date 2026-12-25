import type { MediaKind } from '@anvaya/shared'
import { readAll, streamed, textAt, Unclean } from './bytes'
import type { Bytes, Heard, Upload } from './bytes'
import { changing } from './changes'
import { sourceOf } from './ebml'
import type { Source } from './ebml'
import { cleanJpeg } from './jpeg'
import { cleanMp3 } from './mp3'
import { planMp4 } from './mp4'
import { cleanOgg } from './ogg'
import { cleanPng } from './png'
import { cleanWebm, packed } from './webm'
import { cleanWebp } from './webp'
import { planWav } from './wav'

export { Unclean } from './bytes'
export type { Bytes, Upload } from './bytes'

export interface Cleaned {
  bytes: number
  content: ReadableStream<Bytes>
  /** Of a voice, once all of its content has gone by. Of a film, what an MP4 says about itself. */
  heard: Heard
}

const A_DAY = 24 * 60 * 60
/** A film can claim to last for centuries. More than a day is too long for everything, so no more is kept. */
export const secondsOf = ({ ms }: Heard) => (ms === null ? null : Math.min(Math.ceil(ms / 1000), A_DAY))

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

/**
 * A copy without the place, the time, the device or anyone's name. Pictures are small enough to hold in memory.
 * Films and voices stream past, and may still throw `Unclean` halfway.
 */
export async function clean(kind: MediaKind, contentType: string, file: Upload): Promise<Cleaned> {
  const picture = PICTURES[contentType]
  if (picture) {
    const bytes = await picture(await readAll(await file.read(0, file.size)))
    return { bytes: bytes.length, content: new Blob([bytes]).stream(), heard: { ms: null } }
  }
  if (contentType === 'audio/wav') return cleanWav(kind, file)
  const isVoice = kind === 'voice'
  if (/^(?:video|audio)\/(?:mp4|quicktime)$/.test(contentType)) {
    const { changes, heard } = await planMp4(file, isVoice ? 'voice' : 'video')
    const content = (await file.read(0, file.size)).pipeThrough(changing(changes, file.size))
    return { bytes: file.size, content, heard }
  }
  const heard: Heard = { ms: isVoice ? 0 : null }
  const passing = PASSING[contentType]
  if (!passing) throw new Unclean()
  const content = streamOf(passingBy(file, (source) => passing(source, file.size, heard, isVoice)))
  return { bytes: file.size, content, heard }
}

type Pass = (source: Source, size: number, heard: Heard, isVoice: boolean) => AsyncGenerator<Bytes>
/** These are cleaned while they stream past. */
const PASSING: Partial<Record<string, Pass>> = {
  'video/webm': cleanWebm,
  'audio/webm': cleanWebm,
  'audio/ogg': cleanOgg,
  'audio/mpeg': cleanMp3,
}

/** Any shorter doesn't sound like them. Sarvam takes no longer ones. */
const SAMPLE_MS = { least: 3000, most: 15_000 }

async function cleanWav(kind: MediaKind, file: Upload): Promise<Cleaned> {
  const { header, from, to, ms } = await planWav(file)
  if (kind === 'voice_sample' && (ms < SAMPLE_MS.least || ms > SAMPLE_MS.most)) throw new Unclean()
  const size = to - from
  async function* all(): AsyncGenerator<Bytes, undefined> {
    yield header
    yield* streamed(await file.read(from, to))
    if (size % 2 === 1) yield new Uint8Array(1)
  }
  return { bytes: header.length + size + (size % 2), content: streamOf(all()), heard: { ms } }
}

async function* passingBy(
  file: Upload,
  pass: (source: Source) => AsyncGenerator<Bytes>,
): AsyncGenerator<Bytes, undefined> {
  const source = sourceOf(await file.read(0, file.size))
  try {
    yield* packed(pass(source))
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
