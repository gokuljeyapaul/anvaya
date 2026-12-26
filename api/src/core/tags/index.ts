import type { CircleId, Input, MyTag, NewTag, PersonId } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import { readMyTag } from '../../access/seeing-tags'
import { peopleIn, startAnew, tellNew } from '../../access/sight'
import { isStillIn, mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import type { Checking, Which } from '../safety'
import { partsOf, whyNotNamed } from './naming'
import type { NotNamed } from './naming'

export { forgetTagsIn, forgetTagsOf, nameNoChild } from './ending'
export { whyNotNamed } from './naming'
export type { NotNamed } from './naming'
export { handOverTags, keepSuggestion, suggest } from './suggesting'

interface TagsNeeds {
  db: DatabasePort
  safety: Pick<Checking, 'mark' | 'settled'>
}

interface Before {
  id: string
  parts: ReturnType<typeof partsOf>
}

/** Who somebody says they are in one circle. A row of one is never read for another. Owns: tag. */
export function createTags({ db, safety }: TagsNeeds) {
  /** Words that change keep their place, so reports of them stay. Anything else is a new tag. */
  async function save(tx: DatabasePort, person: PersonId, circleId: CircleId, tag: NewTag): Promise<Which | null> {
    const [before] = await tx.query<Before>(
      `select id, json_build_array(wanted_words, what, of_person_id, of_child_id) as parts
         from tag where circle_id = $1 and person_id = $2 and not is_suggestion for update`,
      [circleId, person],
    )
    const parts = partsOf(tag)
    const [words] = parts
    if (before && JSON.stringify(before.parts) === JSON.stringify(parts)) {
      return words === null ? null : { kind: 'tag', id: before.id }
    }
    if (before && before.parts[0] !== null && words !== null) {
      await tx.query('update tag set wanted_words = $2 where id = $1', [before.id, words])
      return { kind: 'tag', id: before.id }
    }
    if (before) await remove(tx, person, circleId)
    const [made] = await tx.query<{ id: string }>(
      `insert into tag (circle_id, person_id, wanted_words, what, of_person_id, of_child_id)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [circleId, person, ...parts],
    )
    if (!made) throw new Error('An insert returned no tag')
    if (words !== null) return { kind: 'tag', id: made.id }
    await tellNew(tx, await peopleIn(tx, [circleId]))
    return null
  }

  return {
    see: (person: PersonId, circleId: CircleId): Promise<MyTag> => readMyTag(db, person, circleId),

    /** Also a yes to what was suggested, and that is over then. */
    async set(person: PersonId, { circleId, tag }: Input<'setMyTag'>): Promise<MyTag | NotNamed> {
      const saved = await db.transaction(async (tx) => {
        await tx.query('select 1 from circle where id = $1 for share', [circleId])
        if (!(await isStillIn(tx, person, [circleId]))) return 'not_found'
        await mustStillBeHere(tx, person)
        const refused = await whyNotNamed(tx, { tag, circleId, by: person, about: person })
        if (refused) return refused
        const which = await save(tx, person, circleId, tag)
        if (which) await safety.mark(tx, which, person)
        await endSuggestion(tx, person, circleId)
        return { which }
      })
      if (typeof saved === 'string') return saved
      if (saved.which) await safety.settled(saved.which)
      return readMyTag(db, person, circleId)
    },

    /** Nothing at all is said of them there any more, also not what was suggested. */
    remove: (person: PersonId, circleId: CircleId): Promise<void> =>
      db.transaction(async (tx) => {
        await remove(tx, person, circleId)
        await endSuggestion(tx, person, circleId)
      }),

    /**
     * For a core member. Words that others can't read, because they wait or were closed, are as if there were none, and
     * so is a suggestion.
     */
    takeOut: (actor: PersonId, { circleId, personId }: Input<'takeOutTag'>): Promise<'taken_out' | 'not_found'> =>
      db.transaction(async (tx) => {
        await tx.query('select 1 from circle where id = $1 for share', [circleId])
        if (!(await isStillCore(tx, actor, circleId))) return 'not_found'
        return (await remove(tx, personId, circleId, '(what is not null or words is not null)'))
          ? 'taken_out'
          : 'not_found'
      }),
  }
}

/** Whether there was one. */
async function remove(tx: DatabasePort, person: PersonId, circleId: CircleId, only = 'true'): Promise<boolean> {
  const gone = await tx.query(
    `delete from tag where circle_id = $1 and person_id = $2 and not is_suggestion and ${only} returning 1`,
    [circleId, person],
  )
  if (gone.length > 0) await startAnew(tx, await peopleIn(tx, [circleId]))
  return gone.length > 0
}

const endSuggestion = (tx: DatabasePort, person: PersonId, circleId: CircleId) =>
  tx.query('delete from tag where circle_id = $1 and person_id = $2 and is_suggestion', [circleId, person])

export type Tags = ReturnType<typeof createTags>
