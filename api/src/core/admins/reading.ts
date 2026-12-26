import type { AdminCase, Input, Output, PersonId } from '@anvaya/shared'
import type { DatabasePort, SignInPort } from '../../integrations/ports'
import { microseconds, pageFrom, placeIn } from '../page'
import type { Place } from '../page'
import { contentOf, ownWords, readThing } from '../safety'
import type { SharedFile } from '../safety'
import { findCase, MAY_SEE, SHOWN, WAITS } from './case'
import type { Case } from './case'
import { createCopies } from './copies'
import type { CopiesNeeds } from './copies'
import { writeDown } from './records'

export interface ReadingNeeds extends CopiesNeeds {
  signIn: Pick<SignInPort, 'emailOf'>
  linkSecret: string
}

interface Kept {
  words: string | null
  files: Pick<SharedFile, 'path' | 'kind'>[]
}
/** As many as an admin is shown of what its author changed. All of it is kept. */
const MOST_EARLIER = 10
/** What may be about a child comes before everything else, whatever came later. */
const AT = `(${microseconds('opened_at')} + case why when 'child' then 4000000000000000 else 0 end)`

/** What admins may see. Each look at a thing, and at whose it is, is written down before they get it. */
export function createReading(needs: ReadingNeeds) {
  const { db, signIn, linkSecret } = needs
  const copyOf = createCopies(needs)
  const see = async (admin: PersonId, caseId: string): Promise<AdminCase | null> => {
    const [found] = await db.query<AdminCase>(`select ${SHOWN} from admin_case where id = $2 and ${MAY_SEE}`, [
      admin,
      caseId,
    ])
    return found ?? null
  }

  /** Null once its author has said something else, or it has gone. What may involve a child is kept as it was. */
  async function readWhole({ id, what, content, childCaseId }: Case): Promise<Kept | null> {
    if (childCaseId !== null) return readChildCase(db, id)
    const thing = await readThing(db, what)
    if (!thing || (await contentOf(linkSecret, thing)) !== content) return null
    return {
      words: ownWords(thing).join('\n\n') || null,
      files: thing.files.filter(({ status }) => status === 'ready'),
    }
  }

  async function withLinks({ words, files }: Kept) {
    const shown = []
    for (const file of files) {
      const link = await copyOf(file)
      if (link) shown.push({ kind: file.kind, ...link })
    }
    return { words, files: shown }
  }

  return {
    see,

    /** What still waits, first what may be about a child, and then the last one first. Null when `before` is no place in the list. */
    async waiting(admin: PersonId, { before, limit }: Input<'seeCases'>): Promise<Output<'seeCases'> | null> {
      const from = placeIn(before)
      if (from === undefined) return null
      const rows = await db.query<AdminCase & Place>(
        `select ${SHOWN}, ${AT}::text as at from admin_case
          where ${WAITS} and ($2::bigint is null or (${AT}, id) < ($2::bigint, $3::uuid))
          order by ${AT} desc, id desc limit $4`,
        [admin, from?.at ?? null, from?.id ?? null, limit + 1],
      )
      const { shown, next } = pageFrom(rows, limit)
      return { items: shown, next }
    },

    /** A child case opens only for whoever says that they mean to. */
    async look(
      admin: PersonId,
      { caseId, mayShowAChild }: Input<'lookAtCase'>,
    ): Promise<Output<'lookAtCase'> | 'not_found' | 'child_case'> {
      const found = await findCase(db, admin, caseId)
      if (!found?.isHere) return 'not_found'
      if (found.why === 'child' && !mayShowAChild) return 'child_case'
      const whole = await readWhole(found)
      if (!whole) return 'not_found'
      await writeDown(db, admin, 'looked', found)
      const earlier = []
      for (const before of found.childCaseId === null ? [] : await readEarlier(db, found)) {
        earlier.push(await withLinks(before))
      }
      return { ...(await withLinks(whole)), earlier }
    },

    /** Null for any other case, as if it weren't there. */
    async whoItIs(admin: PersonId, { caseId, because }: Input<'askWhoItIs'>): Promise<Output<'askWhoItIs'> | null> {
      const found = await findCase(db, admin, caseId)
      if (!found || !['child', 'order'].includes(found.why)) return null
      await writeDown(db, admin, 'asked_who', found, { because })
      const [author] = await db.query<{ name: string | null; loginId: string | null }>(
        `select coalesce(person.wanted_name, person.name, kept.author_name) as name, login_id as "loginId"
           from admin_case left join person on person.id = admin_case.author_id
           left join child_case kept on kept.id = child_case_id
          where admin_case.id = $1`,
        [caseId],
      )
      if (found.authorId === null || !author?.name) return { people: [] }
      const email = author.loginId === null ? null : await signIn.emailOf(author.loginId)
      return { people: [{ as: 'Person A', personId: found.authorId, name: author.name, email }] }
    },
  }
}

/** As SQL over `child_case` and `admin_case`. */
const KEPT = `words, coalesce((select json_agg(json_build_object('path', path, 'kind', file_kind) order by place)
              from unnest(paths, file_kinds) with ordinality as one (path, file_kind, place)), '[]') as files`

const readEarlier = (db: DatabasePort, { id, what }: Case) =>
  db.query<Kept>(
    `select ${KEPT} from admin_case join child_case kept on kept.id = child_case_id
      where admin_case.thing_id = $1 and admin_case.id <> $2 order by opened_at desc limit $3`,
    [what.id, id, MOST_EARLIER],
  )

/** Even when the thing itself has gone. */
async function readChildCase(db: DatabasePort, caseId: string) {
  const [kept] = await db.query<Kept>(
    `select ${KEPT}
       from admin_case join child_case kept on kept.id = child_case_id where admin_case.id = $1`,
    [caseId],
  )
  return kept ?? null
}
