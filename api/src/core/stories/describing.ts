import type { Turn, TurnId } from '@anvaya/shared'
import type { DatabasePort, FilesPort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'

export interface DescribingNeeds {
  files: Pick<FilesPort, 'playLink'>
  jobs: Pick<Jobs, 'readAloudOf' | 'understandingOf'>
}

/** What AI made of a turn, for one person. `isForThem` when it was said to them. */
export type Describe = (
  db: DatabasePort,
  turn: Pick<Turn, 'id' | 'kind' | 'text'>,
  isForThem: boolean,
) => Promise<Pick<Turn, 'understanding' | 'readAloud'>>

export type ReadAloudOf = (db: DatabasePort, turnId: TurnId) => Promise<Turn['readAloud']>

export function createDescribing({ files, jobs }: DescribingNeeds): { describe: Describe; readAloudOf: ReadAloudOf } {
  const readAloudOf: ReadAloudOf = async (db, turnId) => {
    const made = await jobs.readAloudOf(db, turnId)
    return made && { text: made.text, ...(await files.playLink(made.path)) }
  }
  return {
    readAloudOf,
    async describe(db, { id, kind, text }, isForThem) {
      const isReadAloud = kind === 'question' || text !== null
      return {
        understanding: await jobs.understandingOf(db, id, isForThem || !isReadAloud),
        readAloud: isForThem && isReadAloud ? await readAloudOf(db, id) : null,
      }
    },
  }
}
