import { Language } from '@anvaya/shared'
import type { Tale } from '@anvaya/shared'
import { squirrel } from './squirrel'
import { tortoise } from './tortoise'

export interface TaleOnShelf {
  id: string
  /** By language. Each is told in our own words. */
  texts: Partial<Record<string, { title: string; text: string }>>
}

/** Everything a copied voice may read, but for its owner's own stories. Not from the database, so nobody can add to it. */
export function createShelf(tales: TaleOnShelf[] = [squirrel, tortoise]) {
  const byId = new Map(tales.map((tale) => [tale.id, new Map(Object.entries(tale.texts))]))
  return {
    find: (taleId: string, language: string) => byId.get(taleId)?.get(language) ?? null,
    all: (): Tale[] =>
      tales.map(({ id, texts }) => ({
        id,
        languages: Object.entries(texts).flatMap(([language, told]) =>
          told ? [{ language: Language.parse(language), title: told.title }] : [],
        ),
      })),
  }
}

export type Shelf = ReturnType<typeof createShelf>
