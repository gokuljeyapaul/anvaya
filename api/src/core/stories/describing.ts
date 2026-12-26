import type { PersonId, Turn, TurnId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'
import type { PlayLink } from '../links'

export interface DescribingNeeds {
  playLink: PlayLink
  jobs: Pick<Jobs, 'readAloudOf' | 'understandingOf'>
}

/** What AI made of a turn, for one person. `isForThem` when it was said to them. */
export type Describe = (
  db: DatabasePort,
  turn: Pick<Turn, 'id' | 'kind' | 'text'>,
  viewer: { id: PersonId; isForThem: boolean },
) => Promise<Pick<Turn, 'understanding' | 'readAloud'>>

export type ReadAloudOf = (db: DatabasePort, turnId: TurnId, viewer: PersonId) => Promise<Turn['readAloud']>

export function createDescribing({ playLink, jobs }: DescribingNeeds): {
  describe: Describe
  readAloudOf: ReadAloudOf
} {
  const readAloudOf: ReadAloudOf = async (db, turnId, viewer) => {
    const made = await jobs.readAloudOf(db, turnId)
    const link = made && (await playLink(db, viewer, made.path, { kind: 'turn', id: turnId }))
    return link && { text: made.text, ...link }
  }
  return {
    readAloudOf,
    async describe(db, { id, kind, text }, { id: viewer, isForThem }) {
      const isReadAloud = kind === 'question' || text !== null
      return {
        understanding: await jobs.understandingOf(db, id, isForThem || !isReadAloud),
        readAloud: isForThem && isReadAloud ? await readAloudOf(db, id, viewer) : null,
      }
    },
  }
}
