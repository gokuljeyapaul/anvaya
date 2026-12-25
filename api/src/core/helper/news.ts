import type { HelperItem, NewsItem, PersonId } from '@anvaya/shared'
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
  const [turns, landed] = await Promise.all([turnsFor(stories, personId), letters.landedFor(personId, since)])
  const items: { at: number; item: HelperItem }[] = [
    ...turns.map(({ kind, turnId: id, from, arrivedAt }) => ({
      at: Date.parse(arrivedAt),
      item: { kind, id, from: from.name },
    })),
    ...landed.map(({ id, from, landedAt }) => ({
      at: Date.parse(landedAt),
      item: { kind: 'letter' as const, id, from },
    })),
  ]
  return items.toSorted((a, b) => b.at - a.at).map(({ item }) => item)
}

const AT_ONCE = 50

/** All of them, so that an old one from somebody isn't missed. */
async function turnsFor(stories: NewsNeeds['stories'], personId: PersonId): Promise<NewsItem[]> {
  const all: NewsItem[] = []
  let before: string | null | undefined
  while (before !== null) {
    const page = await stories.newsFor(personId, { limit: AT_ONCE, ...(before && { before }) })
    all.push(...(page?.items ?? []))
    before = page?.next ?? null
  }
  return all
}
