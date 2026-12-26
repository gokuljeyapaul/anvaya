import { createHash } from 'node:crypto'
import type { Language } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { createFakeAi } from '../../api/src/integrations/fake'
import type { FakeAi } from '../../api/src/integrations/fake'
import { AiFailed } from '../../api/src/integrations/ports'
import { send } from './circles'
import { letterWorld } from './letters'
import type { LetterWorld } from './letters'
import { jpeg } from './made/jpeg'
import { VOICES } from './made/voices'
import { sends } from './media'
import type { Media } from './media'
import { must } from './people'
import type { Products } from './product-types'
import type { World, WorldOptions } from './world'

export interface LetterDraft {
  id: string
  /** `daily_limit` waits until there is money again. `failed` means it couldn't be typed out. */
  status: 'waiting' | 'ready' | 'failed' | 'daily_limit'
  text: string | null
  media: Media[]
}
/** A letter in another language. The original stays in `seeLetter`. */
export interface Translated {
  language: string
  status: LetterDraft['status']
  text: string | null
}

/** One recording, or the pictures of 1 to 10 pages. Without a language, it is the writer's own. */
export const startDraft = (call: Call, mediaIds: string[], more: { language?: string } = {}) =>
  send<LetterDraft>(call, 'startLetterDraft', { mediaIds, ...more })
export const seeDraft = (call: Call, draftId: string) => send<LetterDraft>(call, 'seeLetterDraft', { draftId })
/** Asks for it. Asking again never pays again. */
export const readLetterIn = (call: Call, letterId: string, language: string) =>
  send<Translated>(call, 'readLetterIn', { letterId, language })
/** Says how it is going, and asks for nothing. */
export const seeLetterIn = (call: Call, letterId: string, language: string) =>
  send<Translated>(call, 'seeLetterIn', { letterId, language })

export const SPOKEN = 'Dear Meera, the mangoes came.'
export const WRITTEN = 'Two cups of rice, one of dal.'
/** 7 paise, at 50 a minute. */
const SECONDS = 8.4

export const failure = (name: string, charged: boolean, next: 'retry' | 'give_up') =>
  Object.assign(new AiFailed(name, { charged, next }), { heard: SPOKEN })

export type Step = 'start_letter' | 'look_letter' | 'forget_letter' | 'start_pages' | 'look_pages' | 'translate_letter'
interface Job {
  kind: 'letter' | 'pages'
  forgotten: boolean
}

export interface Helpers {
  ai: FakeAi
  /** Every request, in order. Only starting and translating cost money. */
  steps: Step[]
  /** Every job paid for. The same pages always give the same one. */
  jobs: Map<string, Job>
  /** What was asked of each paid request. */
  asked: { step: Step; language: Language; to?: Language; text?: string; files?: Uint8Array[] }[]
  /** Runs before a step is answered. Throwing makes it fail. */
  before: Partial<Record<Step, (times: number) => void>>
  /** Whether jobs are still working when somebody looks. */
  working: boolean
  /** Dictate won't delete a job that is still working. */
  tooEarlyToForget: boolean
}

/** Dictate, Document AI and Sarvam Translate, as slow and as troublesome as a test wants. */
export function createHelpers(): Helpers {
  const ai = createFakeAi()
  const helpers: Helpers = {
    ai,
    steps: [],
    jobs: new Map(),
    asked: [],
    before: {},
    working: false,
    tooEarlyToForget: false,
  }
  const note = (step: Step) => {
    helpers.steps.push(step)
    helpers.before[step]?.(helpers.steps.filter((one) => one === step).length)
  }
  /** Gone, deleted and never made all look the same. */
  const found = (jobId: string, kind: Job['kind'], name: string) => {
    const job = helpers.jobs.get(jobId)
    if (job?.kind !== kind || job.forgotten) throw failure(name, true, 'give_up')
  }

  const dictation: Products['dictation'] = {
    async startTidying({ audio, language }) {
      const files = [new Uint8Array(await new Response(audio).arrayBuffer())]
      helpers.asked.push({ step: 'start_letter', language, files })
      note('start_letter')
      const jobId = `letter-${String(helpers.jobs.size + 1)}`
      helpers.jobs.set(jobId, { kind: 'letter', forgotten: false })
      return { jobId }
    },
    fetchLetter: later((jobId) => {
      note('look_letter')
      found(jobId, 'letter', 'DictationUnknown')
      return helpers.working ? { status: 'working' } : { status: 'done', text: SPOKEN, seconds: SECONDS }
    }),
    forgetLetter: later((jobId) => {
      note('forget_letter')
      if (helpers.tooEarlyToForget) return { status: 'working' }
      const job = helpers.jobs.get(jobId)
      if (job) job.forgotten = true
      return { status: 'forgotten' }
    }),
  }
  const pages: Products['pages'] = {
    startReading: later(({ pages: pictures, language }) => {
      helpers.asked.push({ step: 'start_pages', language, files: pictures.map((one) => new Uint8Array(one)) })
      note('start_pages')
      const same = createHash('sha256').update(language)
      for (const picture of pictures) same.update(new Uint8Array(picture))
      const jobId = `pages-${same.digest('hex')}`
      helpers.jobs.set(jobId, { kind: 'pages', forgotten: false })
      return { jobId }
    }),
    fetchReading: later((jobId) => {
      note('look_pages')
      found(jobId, 'pages', 'ReadingUnknown')
      return helpers.working ? { status: 'working' } : { status: 'done', text: WRITTEN, doubtful: [] }
    }),
  }
  const translation: Products['translation'] = {
    translate: later(({ text, from, to }) => {
      helpers.asked.push({ step: 'translate_letter', language: from, to, text })
      note('translate_letter')
      return `[${to}] ${text}`
    }),
  }
  Object.assign(ai, { dictation, pages, translation })
  return helpers
}

/** Answers later, as anything over a network does. A throw becomes a failed promise. */
function later<Given, T>(work: (given: Given) => T): (given: Given) => Promise<T> {
  return (given) => Promise.resolve().then(() => work(given))
}

export type DraftWorld = LetterWorld & { helpers: Helpers }

export async function draftWorld(options: WorldOptions = {}, start?: string): Promise<DraftWorld> {
  const helpers = createHelpers()
  const world = await letterWorld(start, { ...options, outside: { ai: helpers.ai, nextCallback: () => null } })
  return Object.assign(world, { helpers })
}

export const allowAi = async (call: Call, granted = true) =>
  must(await call('setConsent', { kind: 'ai_processing', granted }))

export const times = ({ steps }: Helpers, step: Step) => steps.filter((one) => one === step).length
/** The jobs at Dictate that could still be deleted. */
export const lettersLeft = ({ jobs }: Helpers) =>
  [...jobs.values()].filter(({ kind, forgotten }) => kind === 'letter' && !forgotten).length

export const speaks = (world: World, call: Call) =>
  sends(world, call, VOICES['audio/wav']?.() ?? new Uint8Array(), { kind: 'voice', contentType: 'audio/wav' })
/** Two pages never look the same. */
export const showsPage = (world: World, call: Call, orientation = 1) =>
  sends(world, call, jpeg({ orientation }), { kind: 'page', contentType: 'image/jpeg' })

/** Moves every moment in the database back, as if this many minutes had passed. Days, such as those of spending, stay, and so does what admins did. */
export async function minutesPass({ db }: Pick<World, 'db'>, minutes: number): Promise<void> {
  const { rows } = await db.query<{ table: string; names: string[] }>(
    `select quote_ident(columns.table_name) as table, json_agg(quote_ident(column_name)) as names
       from information_schema.columns join pg_tables on tablename = columns.table_name and schemaname = 'public'
      where table_schema = 'public' and data_type like 'timestamp%' and table_name <> 'admin_record' group by 1`,
  )
  const moved = rows.map(({ table, names }) => {
    const earlier = names.map((name) => `${name} = ${name} - interval '${String(minutes)} minutes'`)
    return `update ${table} set ${earlier.join(', ')};`
  })
  await db.exec(moved.join('\n'))
}

/** The regular catch-up, a few times over. Nobody looks at a job more often than every few seconds. */
export async function catchUp(world: World, times = 3, minutes = 2): Promise<void> {
  for (let time = 0; time < times; time += 1) {
    await minutesPass(world, minutes)
    await world.tick()
  }
}

export async function spentIn({ db }: Pick<World, 'db'>): Promise<number> {
  const { rows } = await db.query<{ paise: number }>('select coalesce(sum(paise), 0)::int as paise from spending')
  return rows[0]?.paise ?? -1
}
