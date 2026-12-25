import type { DatabasePort } from '../integrations/ports'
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

export type Counting = ReturnType<typeof createCounting>

/** Counts what may happen only so often in a day, which begins with the first. Owns: guess. */
export function createCounting({ db, linkSecret }: CountingNeeds) {
  /** The kind is part of it, so the same person can't be recognised from one kind to another. */
  const keyOf = ({ kind, of }: Pick<Limit, 'kind' | 'of'>) => signedWith(linkSecret, `guess/${kind}/${of}`)

  async function mostByKey(limits: Limit[]): Promise<Map<string, number>> {
    const most = new Map<string, number>()
    for (const limit of limits) most.set(await keyOf(limit), limit.most)
    return most
  }

  return {
    /** Counts first, so asking everything at once gets no further. Null when it was one too many. */
    async take(limits: Limit[]): Promise<{ giveBack: () => Promise<void> } | null> {
      const most = await mostByKey(limits)
      const keys = [...most.keys()]
      const counted = await db.query<{ key: string; tries: number }>(COUNT, [keys])
      const giveBack = async () => {
        await db.query(GIVE_BACK, [keys])
      }
      if (counted.every(({ key, tries }) => tries <= (most.get(key) ?? 0))) return { giveBack }
      await giveBack()
      return null
    },

    async giveBack(limit: Pick<Limit, 'kind' | 'of'>): Promise<void> {
      await db.query(GIVE_BACK, [[await keyOf(limit)]])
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
  select key, 1, now() + interval '1 day' from unnest($1::text[]) as wanted (key) order by key
  on conflict (key) do update set
    tries = case when guess.ends_at <= now() then 1 else guess.tries + 1 end,
    ends_at = case when guess.ends_at <= now() then excluded.ends_at else guess.ends_at end
  returning key, tries`

const GIVE_BACK = `
  update guess set tries = tries - 1
   where key in (select key from guess where key = any($1::text[]) and tries > 0 order by key for update)`
