import { expect, vi } from 'vitest'
import * as consent from '../../api/src/core/consent'
import type { AiPorts, DatabasePort } from '../../api/src/integrations/ports'
import { createTestDatabase } from './database'
import type { Product, Products } from './product-types'

export type { Product }

export function productIn<P extends Product>(ai: AiPorts, name: P): Products[P] {
  const found = new Map<string, unknown>(Object.entries(ai)).get(name)
  expect(found, `ai.${name}`).toBeDefined()
  return found as Products[P]
}

/** What one unit costs, in paise. */
export const PRICES = {
  dictation: 'dictatePerMinute',
  pages: 'readPage',
  translation: 'translatePerThousandCharacters',
  cloneVoice: 'cloneVoicePerThousandCharacters',
} as const satisfies Record<Product, string>

export function priceIn(ai: AiPorts, product: Product): number | undefined {
  return new Map<string, number>(Object.entries(ai.prices)).get(PRICES[product])
}

export const SETTINGS = {
  dictation: 'AI_DICTATION',
  pages: 'AI_PAGES',
  translation: 'AI_TRANSLATION',
  cloneVoice: 'AI_CLONE_VOICE',
} as const satisfies Record<Product, string>

/** Proof that this person agreed to lend their voice, or null when they did not. */
export function voiceConsent(db: DatabasePort, personId: string): Promise<unknown> {
  const found = new Map<string, unknown>(Object.entries(consent)).get('voiceConsent')
  expect(found, 'voiceConsent in core/consent').toBeTypeOf('function')
  return (found as (db: DatabasePort, personId: string) => Promise<unknown>)(db, personId)
}

/** Only the parts of the database that reading a consent needs. */
export async function consentDatabase() {
  const pg = await createTestDatabase()
  const db: DatabasePort = {
    query: async <Row>(sql: string, params: readonly unknown[] = []) => (await pg.query<Row>(sql, [...params])).rows,
    transaction: (work) => work(db),
  }
  /** Somebody who joined, unless told otherwise. A child's profile never has a sign-in. */
  const person = async ({ joined = true } = {}) => {
    const [row] = await db.query<{ id: string }>(
      `insert into person (name, language, login_id) values ('Kamala', 'ta-IN', $1) returning id`,
      [joined ? crypto.randomUUID() : null],
    )
    return row?.id ?? ''
  }
  const says = (personId: string, granted: boolean, kind = 'voice_cloning') =>
    db.query(
      `insert into consent (person_id, kind, granted) values ($1, $2, $3)
       on conflict (person_id, kind) do update set granted = excluded.granted, changed_at = now()`,
      [personId, kind, granted],
    )
  return { db, person, says }
}

/** A real proof, made the only way there is. */
export async function aYes(): Promise<unknown> {
  const { db, person, says } = await consentDatabase()
  const paati = await person()
  await says(paati, true)
  const proof = await voiceConsent(db, paati)
  expect(proof, 'proof of a yes').toBeTruthy()
  return proof
}

export type Ended<T> = { value: T; error?: undefined } | { error: unknown; value?: undefined }

const A_SECOND = 1000
const THREE_HOURS = 3 * 60 * 60

/** Lets hours pass in a moment, so waiting for a job takes no time. Fails when it would wait for ever. */
export async function inNoTime<T>(start: () => Promise<T>): Promise<Ended<T>> {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  try {
    const ended: { how?: Ended<T> } = {}
    void start().then(
      (value) => (ended.how = { value }),
      (error: unknown) => (ended.how = { error }),
    )
    for (let second = 0; second < THREE_HOURS && !ended.how; second += 1) {
      await new Promise((resolve) => setImmediate(resolve))
      await vi.advanceTimersByTimeAsync(A_SECOND)
    }
    return ended.how ?? { error: new Error('Still waiting after three hours') }
  } finally {
    vi.useRealTimers()
  }
}

/** Everything an error could show in a log. */
export function shownBy(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const { name, message, stack, cause } = error
  return [name, message, stack, shownBy(cause ?? ''), JSON.stringify(error)].join(' ')
}
