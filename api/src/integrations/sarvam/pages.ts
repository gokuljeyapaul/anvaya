import { UnusableAnswer } from '../chat'
import { AiFailed } from '../ports'
import type { PagesPort } from '../ports'
import type { CallSarvam } from './client'
import { createPatience } from './patience'
import { wordsInTable } from './table'

const JOBS = '/doc-ai/v1/job'
const MOST_PAGES = 10
const PAUSE_MS = 3000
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

export function createPages(call: CallSarvam): PagesPort {
  return {
    async read({ pages, language }) {
      if (pages.length === 0 || pages.length > MOST_PAGES) throw refused('WrongNumberOfPages')
      const files = pages.map((page, i) => {
        const type = pictureType(page)
        return new File([page], `page-${String(i + 1)}.${type === 'image/png' ? 'png' : 'jpg'}`, { type })
      })
      const form = new FormData()
      for (const file of files) form.append('file', file)
      for (const [name, value] of Object.entries({ language, ...SETTINGS })) form.append(name, value)

      const headers = { 'idempotency-key': await keyFor(pages, { language, ...SETTINGS }) }
      const { job_id: jobId } = ((await call(`${JOBS}/parse`, form, { headers })) ?? {}) as { job_id?: unknown }
      if (typeof jobId !== 'string') throw new UnusableAnswer()
      const documents = await finished(call, `${JOBS}/${encodeURIComponent(jobId)}`)

      const text = files.map(({ name }) => textOf(documents.find(({ filename }) => filename === name))).join('\n\n')
      if (text.trim() === '') throw new AiFailed('NothingWritten', { charged: true, next: 'give_up' })
      return { text: text.trim() }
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

async function finished(call: CallSarvam, job: string): Promise<Document[]> {
  const askUntil = createPatience(PAUSE_MS)
  const state = await askUntil(async () => {
    const { status } = ((await call(`${job}/status`)) ?? {}) as { status?: unknown }
    if (typeof status !== 'string') throw new UnusableAnswer()
    return ['pending', 'running'].includes(status) ? null : status
  })
  // The same key would only find the same half-read letter, or the same failure.
  if (state !== null && state !== 'completed') throw notAllRead()

  const results = state && (await askUntil(async () => ({ found: await call(`${job}/results`) })))
  if (!results) throw new AiFailed('ReadingTookTooLong', { charged: true, next: 'retry' })
  return listIn((results.found as { documents?: Document[] } | null)?.documents)
}

function textOf(document?: Document): string {
  const pages = listIn(document?.pages)
  if (document?.partial || pages.length === 0 || pages.some(({ status }) => status === 'failed')) throw notAllRead()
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
