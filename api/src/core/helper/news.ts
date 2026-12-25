import type { HelperItem, PersonId } from '@anvaya/shared'
import type { Letters } from '../letters'
import type { Stories } from '../stories'

const LETTERS_FOR_MS = 7 * 24 * 60 * 60 * 1000

export interface NewsNeeds {
  stories: Pick<Stories, 'newsFor'>
  letters: Pick<Letters, 'landedFor'>
  now: () => Date
}

/** What they haven't heard yet, and the letters of the last days, the newest first. Never what is in any of it. */
export async function newsOf({ stories, letters, now }: NewsNeeds, personId: PersonId): Promise<HelperItem[]> {
  const since = new Date(now().getTime() - LETTERS_FOR_MS)
  const [turns, landed] = await Promise.all([stories.newsFor(personId), letters.landedFor(personId, since)])
  const items: { at: number; item: HelperItem }[] = [
    ...turns.map(({ kind, turnId: id, from, createdAt }) => ({ at: Date.parse(createdAt), item: { kind, id, from } })),
    ...landed.map(({ id, from, landedAt }) => ({
      at: Date.parse(landedAt),
      item: { kind: 'letter' as const, id, from },
    })),
  ]
  return items.toSorted((a, b) => b.at - a.at).map(({ item }) => item)
}
