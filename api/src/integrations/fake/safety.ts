import { SafetyCategory } from '@anvaya/shared'
import type { CopiesPort } from '../copies-port'
import { AiFailed } from '../ports'
import type { FilesPort } from '../ports'
import type { Chances, Part, SafetyPort, SafetyPrices } from '../safety-port'

type Pass = 'listen' | 'look'

export interface Asked {
  pass: Pass
  kind: Part['kind'] | 'sound'
  /** All that was sent. A picture as text, one letter for each byte. */
  content: string
}

export interface FakeSafety extends SafetyPort {
  prices: SafetyPrices
  /** Every paid look, in order. */
  asked: Asked[]
  /** The passes that are down. */
  broken: Set<Pass>
  /** Waits for this before a look answers. */
  before: () => Promise<void>
  /** What is said in every recording. */
  hears: string
}

/**
 * Sees only marks that were planted, in words or among the bytes of a picture, so nothing indecent is ever needed:
 * `[[violence:0.5]]`. Without a mark, everything is fine.
 */
export function createFakeSafety(): FakeSafety {
  const isUp = (pass: Pass) => {
    if (fake.broken.has(pass)) throw new AiFailed('SafetyIsDown', { charged: false, next: 'retry' })
  }
  const ask = async <T>(pass: Pass, part: Part, answer: (content: string) => T): Promise<T> => {
    const content = part.kind === 'words' ? part.text : asText(part.picture.bytes)
    fake.asked.push({ pass, kind: part.kind, content })
    if (pass === 'look') await fake.before()
    isUp(pass)
    return answer(content)
  }
  const fake: FakeSafety = {
    prices: { listenPerMinute: 50, lookAtWords: 1, lookAtPicture: 5 },
    asked: [],
    broken: new Set(),
    before: () => Promise.resolve(),
    hears: 'A tree grew where we buried your tooth.',
    listen: ({ path }) => {
      fake.asked.push({ pass: 'listen', kind: 'sound', content: path })
      isUp('listen')
      return Promise.resolve({ text: fake.hears, seconds: 20 })
    },
    look: (part) => ask('look', part, chancesIn),
  }
  return fake
}

function chancesIn(content: string): Chances {
  const names = [...SafetyCategory.options, 'orders'] as const
  return Object.fromEntries(
    names.map((name) => [name, Number(new RegExp(`\\[\\[${name}:([\\d.]+)\\]\\]`).exec(content)?.[1] ?? 0.01)]),
  ) as Chances
}

const asBytes = (text: string) => new TextEncoder().encode(text).buffer
const asText = (bytes: ArrayBuffer) => String.fromCharCode(...new Uint8Array(bytes))

export interface FakeCopies extends CopiesPort {
  /** Every file that was opened, in order. */
  opened: string[]
  /** Nobody can open these kinds of file. */
  unopenable: Set<'picture' | 'video'>
  /** What can be seen in every film, one text for each still. */
  film: string[]
}

/** Gives back the file as it is, so its marks are still in it. */
export function createFakeCopies(files: Pick<FilesPort, 'read'>): FakeCopies {
  const copies: FakeCopies = {
    opened: [],
    unopenable: new Set(),
    film: ['a quiet garden'],
    async smaller(path) {
      copies.opened.push(path)
      if (copies.unopenable.has('picture')) return null
      return { bytes: await new Response(await files.read(path)).arrayBuffer(), contentType: 'image/jpeg' }
    },
    stills(path) {
      copies.opened.push(path)
      const stills = copies.film.map((one) => ({ bytes: asBytes(one), contentType: 'image/jpeg' as const }))
      return Promise.resolve(copies.unopenable.has('video') ? null : stills)
    },
  }
  return copies
}
