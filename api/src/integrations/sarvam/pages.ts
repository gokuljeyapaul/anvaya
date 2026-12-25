import { UnusableAnswer } from '../chat'
import { whenStatus } from '../http-failed'
import { AiFailed } from '../ports'
import type { PagesPort } from '../ports'
import type { CallSarvam } from './client'
import { withoutCrossedOut } from './crossed-out'
import { wordsInTable } from './table'

const JOBS = '/doc-ai/v1/job'
const MOST_PAGES = 10
const WORKING = ['pending', 'running']
/** A recipe card is often partly printed. */
const SETTINGS = { content_type: 'mixed', output_format: 'json' }
/** Document AI describes these in its own words, which nobody wrote on the page. */
const DESCRIBED = ['image', 'photograph', 'diagram', 'chart', 'signature']

interface Block {
  text?: unknown
  layout_tag?: string
  reading_order?: number
}
interface Page {
  page_num?: number
  status?: string
  blocks?: Block[]
}
interface Document {
  filename?: string
  partial?: boolean
  pages?: Page[]
}
interface Results {
  usage?: { pages_total?: unknown }
  documents?: Document[]
}

export function createPages(call: CallSarvam): PagesPort {
  return {
    async startReading({ pages, language }) {
      if (pages.length === 0 || pages.length > MOST_PAGES) throw refused('WrongNumberOfPages')
      const files = pages.map((page, i) => {
        const type = pictureType(page)
        // Whoever fetches the words has only these names to put them in order.
        return new File([page], `page-${String(i + 1)}.${type === 'image/png' ? 'png' : 'jpg'}`, { type })
      })
      const form = new FormData()
      for (const file of files) form.append('file', file)
      for (const [name, value] of Object.entries({ language, ...SETTINGS })) form.append(name, value)

      const headers = { 'idempotency-key': await keyFor(pages, { language, ...SETTINGS }) }
      const { job_id: jobId } = ((await call(`${JOBS}/parse`, form, { headers })) ?? {}) as { job_id?: unknown }
      if (typeof jobId !== 'string') throw new UnusableAnswer()
      return { jobId }
    },

    async fetchReading(jobId) {
      const job = `${JOBS}/${encodeURIComponent(jobId)}`
      const { status } = ((await call(`${job}/status`).catch(whenStatus(404, unknownJob))) ?? {}) as {
        status?: unknown
      }
      if (typeof status !== 'string') throw new UnusableAnswer()
      if (WORKING.includes(status)) return { status: 'working' }
      if (status !== 'completed') throw endedAs(status)

      const results = await call(`${job}/results`)
        .catch(whenStatus(404, unknownJob))
        .catch(whenStatus(409, () => NOT_READY))
      return results === NOT_READY ? { status: 'working' } : { status: 'done', ...wordsIn(results) }
    },
  }
}

function pictureType(page: ArrayBuffer): string {
  const start = String.fromCharCode(...new Uint8Array(page.slice(0, 8)))
  if (start.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (start === '\x89PNG\r\n\x1a\n') return 'image/png'
  throw refused('NotAPageSarvamCanRead')
}

const refused = (name: string) => new AiFailed(name, { charged: false, next: 'give_up' })

/** The same request always gets the same key, so asking again finds the job that is already paid for. */
async function keyFor(pages: ArrayBuffer[], settings: object): Promise<string> {
  const prints = await Promise.all(pages.map(fingerprint))
  return fingerprint(new TextEncoder().encode(JSON.stringify([settings, prints])))
}

async function fingerprint(bytes: BufferSource): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

const NOT_READY = Symbol('not ready')

/** Never made, or too old. Sarvam doesn't say which, so it may have been paid for. */
function unknownJob(): never {
  throw new AiFailed('ReadingUnknown', { charged: true, next: 'give_up' })
}

/** The same key would only find the same half-read letter, or the same failure. */
function endedAs(status: string): Error {
  if (status === 'partially_completed') return notAllRead()
  if (!['failed', 'rejected'].includes(status)) return new UnusableAnswer()
  return new AiFailed('ReadingFailed', { charged: true, next: 'give_up' })
}

function wordsIn(results: unknown): { text: string; doubtful: string[] } {
  const { documents, usage } = (results ?? {}) as Results
  const read = inOrder(listIn(documents), numberOf)
  // Without the names we gave them, nobody knows which page comes first.
  if (read.length > 1 && read.some((one) => Number.isNaN(numberOf(one)))) throw new UnusableAnswer()
  const count = usage?.pages_total
  if (typeof count !== 'number') throw new UnusableAnswer()
  if (read.reduce((sum, { pages }) => sum + (pages?.length ?? 0), 0) !== count) throw notAllRead()

  // Each page by itself, so a bracket never finds its other half on the next one.
  const cleaned = read.map((page) => withoutCrossedOut(textOf(page)))
  const text = cleaned
    .map((page) => page.text)
    .filter(Boolean)
    .join('\n\n')
    .trim()
  const doubtful = cleaned.flatMap((page) => page.doubtful)
  if (text === '' && doubtful.length === 0) throw new AiFailed('NothingWritten', { charged: true, next: 'give_up' })
  return { text, doubtful }
}

const numberOf = ({ filename = '' }: Document) => Number(/^page-(\d+)\./u.exec(filename)?.[1])

function textOf({ partial, pages }: Document): string {
  if (partial || !pages?.length || pages.some(({ status }) => status === 'failed')) throw notAllRead()
  return inOrder(pages, ({ page_num: number }) => number)
    .flatMap(({ blocks }) => inOrder(listIn(blocks), ({ reading_order: order }) => order))
    .filter(({ layout_tag: tag = '' }) => !DESCRIBED.includes(tag))
    .map(({ text, layout_tag: tag }) => {
      if (typeof text !== 'string') throw new UnusableAnswer()
      return tag === 'table' ? wordsInTable(text) : text
    })
    .join('\n')
}

const notAllRead = () => new AiFailed('NotAllPagesRead', { charged: true, next: 'give_up' })

const inOrder = <T>(all: T[], place: (one: T) => number | undefined) =>
  all.toSorted((a, b) => (place(a) ?? 0) - (place(b) ?? 0))

function listIn<T>(list: T[] | null | undefined): T[] {
  if (!Array.isArray(list)) throw new UnusableAnswer()
  return list
}
