import type { DatabasePort } from '../integrations/ports'
import { networksOf } from './network'
import { signedWith } from './secret-token'

export interface CountingNeeds {
  db: DatabasePort
  linkSecret: string
}

export interface Limit {
  kind: string
  /** Whose it is. Only something made from it with our secret is kept. */
  of: string
  most: number
}

type Counted = Pick<Limit, 'kind' | 'of'>
export type Counting = ReturnType<typeof createCounting>

/** For whoever shares a connection, and for the range of addresses it belongs to. `also` is what else it is about. */
export const networkLimits = (kind: string, most: number, address: string, also = ''): Limit[] =>
  networksOf(address).map(({ name, times }) => ({ kind, of: name + also, most: most * times }))

/** Counts what may happen only so often in a day, or in an hour, which begins with the first. Owns: guess. */
export function createCounting({ db, linkSecret }: CountingNeeds) {
  /** The kind is part of it, so the same person can't be recognised from one kind to another. */
  const keyOf = ({ kind, of }: Counted) => signedWith(linkSecret, `guess/${kind}/${of}`)
  const keysOf = (counted: Counted[]) => Promise.all(counted.map(keyOf))

  async function mostByKey(limits: Limit[]): Promise<Map<string, number>> {
    const keys = await keysOf(limits)
    return new Map(limits.map(({ most }, i) => [keys[i] ?? '', most]))
  }

  /** Counts first, so asking everything at once gets no further. Null when it was one too many. */
  async function take(
    limits: Limit[],
    within: 'day' | 'hour' = 'day',
  ): Promise<{ giveBack: () => Promise<void> } | null> {
    const most = await mostByKey(limits)
    const keys = [...most.keys()]
    const counted = await db.query<{ key: string; tries: number }>(COUNT, [keys, `1 ${within}`])
    const giveBack = async () => {
      await db.query(GIVE_BACK, [keys])
    }
    if (counted.every(({ key, tries }) => tries <= (most.get(key) ?? 0))) return { giveBack }
    await giveBack()
    return null
  }

  return {
    take,

    /** Does something only so often. What `counts` says no to is given back, and so is whatever fails. */
    async within<T>(
      limits: Limit[],
      work: () => Promise<T>,
      counts: (outcome: T) => boolean,
    ): Promise<T | 'too_many_tries'> {
      const taken = await take(limits)
      if (!taken) return 'too_many_tries'
      let isCounted = false
      try {
        const outcome = await work()
        isCounted = counts(outcome)
        return outcome
      } finally {
        if (!isCounted) await taken.giveBack()
      }
    },

    /** Starts again from nothing. */
    async forget(counted: Counted[]): Promise<void> {
      await db.query('delete from guess where key = any($1::text[])', [await keysOf(counted)])
    },

    /** Only looks, and counts nothing. */
    async isReached(limits: Limit[]): Promise<boolean> {
      const most = await mostByKey(limits)
      const counted = await db.query<{ key: string; tries: number }>(
        'select key, tries from guess where key = any($1::text[]) and ends_at > now()',
        [[...most.keys()]],
      )
      return counted.some(({ key, tries }) => tries >= (most.get(key) ?? 0))
    },
  }
}

/** Always in the same order, so two at once wait for each other instead of standing in each other's way. */
const COUNT = `
  insert into guess (key, tries, ends_at)
  select key, 1, now() + $2::text::interval from unnest($1::text[]) as wanted (key) order by key
  on conflict (key) do update set
    tries = case when guess.ends_at <= now() then 1 else guess.tries + 1 end,
    ends_at = case when guess.ends_at <= now() then excluded.ends_at else guess.ends_at end
  returning key, tries`

const GIVE_BACK = `
  update guess set tries = tries - 1
   where key in (select key from guess where key = any($1::text[]) and tries > 0 order by key for update)`
