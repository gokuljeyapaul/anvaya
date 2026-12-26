import type { CircleId, Gone, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'
import { isClosedFile } from './safe'
import { KINDS } from './sight-kinds'
import type { Kind } from './sight-kinds'

/** Something whose sight may end or begin. Whether a letter has landed, only the app's own clock says. */
export type Seen = { kind: Exclude<Kind, 'letter'>; id: string } | { kind: 'letter'; id: string; now: Date }

/** Somebody who can see one thing. */
interface Sees {
  kind: Kind
  id: string
  personId: PersonId
}
interface FileOf {
  kind: Kind
  id: string
  path: string
  /** Nobody may open it, not even its owner, who still sees the thing. */
  isClosed: boolean
}
/** Who may no longer open what. Null means everybody, or everything. */
interface Lost {
  personId: PersonId | null
  path: string | null
}

/** Kept until the change is saved: see `movingFilesAfter`. */
const losses = new WeakMap<DatabasePort, Lost[]>()

/**
 * The one place for everything that ends what somebody can see, or lets them see it. Whatever changes that happens
 * inside `change`, in a transaction that holds these things. Whoever saw one before and can't after it is told so on
 * their open screens, and their links to its files end. It asks the same rules as everything else, so nobody has to say
 * who that is. What hangs on a thing, as the replies on a story, is looked at with it. Somebody without an account has
 * no such screen, but may hold a private link, which plays a question.
 */
export async function whileWatched<T>(tx: DatabasePort, things: readonly Seen[], change: () => Promise<T>): Promise<T> {
  const all = await withWhatHangsOn(tx, things)
  const [before, had] = [await whoSees(tx, all, 'soon'), await filesOf(tx, all)]
  const outcome = await change()
  const [after, has] = [await whoSees(tx, all, 'soon'), await filesOf(tx, all)]
  const gone = without(before, after)
  await tellGone(tx, gone)
  await noteLost(tx, lostFiles(gone, had, has))
  await tellOpened(tx, without(after, before))
  return outcome
}

/** For a change too big to list: a circle that closes, somebody who leaves. Their open screens clear everything. */
export async function startAnew(tx: DatabasePort, personIds: readonly PersonId[]): Promise<void> {
  const people = [...new Set(personIds)].toSorted()
  await tx.query(
    `insert into change (person_id, what)
     select id, 'everything' from person where id = any($1::uuid[]) and login_id is not null`,
    [people],
  )
  await noteLost(
    tx,
    people.map((personId) => ({ personId, path: null })),
  )
}

/** Their open screens ask again. Nobody hears what it is. */
export async function tellNew(tx: DatabasePort, personIds: readonly PersonId[]): Promise<void> {
  await tx.query(
    `insert into change (person_id, what)
     select id, 'new' from person where id = any($1::uuid[]) and login_id is not null`,
    [personIds],
  )
}

/** For whoever may no longer open these files, though they lose nothing else. One that they still may, they ask for again. */
export async function endLinksTo(tx: DatabasePort, personIds: readonly PersonId[], paths: string[] | 'all') {
  await noteLost(
    tx,
    personIds.flatMap((personId) => (paths === 'all' ? [null] : paths).map((path) => ({ personId, path }))),
  )
}

/** Of an account that has closed, after everything else. Which links end was noted before. */
export async function forgetScreensOf(tx: DatabasePort, person: PersonId): Promise<void> {
  await tx.query('delete from change where person_id = $1', [person])
  await tx.query('delete from file_link where person_id = $1', [person])
}

/** Everybody who is in one of these circles now. */
export async function peopleIn(db: DatabasePort, circleIds: readonly CircleId[]): Promise<PersonId[]> {
  const people = await db.query<{ id: PersonId }>(
    'select distinct person_id as id from circle_member where circle_id = any($1::uuid[]) and removed_at is null',
    [circleIds],
  )
  return people.map(({ id }) => id)
}

/** Everybody who is in a circle with them now, and they themselves. They read their name and see their picture. */
export async function peopleAround(db: DatabasePort, person: string): Promise<PersonId[]> {
  const circles = await db.query<{ id: CircleId }>(
    'select circle_id as id from circle_member where person_id = $1 and removed_at is null',
    [person],
  )
  return peopleIn(
    db,
    circles.map(({ id }) => id),
  )
}

export async function peopleWhoSee(db: DatabasePort, things: readonly Seen[]): Promise<PersonId[]> {
  return (await whoSees(db, things, 'now')).map(({ personId }) => personId)
}

/** Of these, what this person can see now. */
export async function stillSeen(db: DatabasePort, person: PersonId, things: readonly Seen[]): Promise<Gone[]> {
  const seen = await whoSees(db, things, 'now', person)
  return seen.map(({ kind, id }) => ({ kind, id }))
}

/**
 * Once a change is saved, whoever was just asking for a link may have got one since we looked. So the links are looked
 * for once more, and then the files move. No module can forget it, because every transaction goes through here.
 */
export function movingFilesAfter(db: DatabasePort, move: () => void): DatabasePort {
  return {
    query: (sql, params) => db.query(sql, params),
    async transaction(work) {
      let lost: Lost[] = []
      const outcome = await db.transaction(async (tx) => {
        const done = await work(tx)
        lost = losses.get(tx) ?? []
        return done
      })
      if (lost.length > 0) {
        await endLinks(db, lost)
        move()
      }
      return outcome
    },
  }
}

/** With somebody's sight of a thing go its files. A file that isn't in it any more, or is closed, goes from everybody. */
function lostFiles(gone: Sees[], had: FileOf[], has: FileOf[]): Lost[] {
  const isOf = (thing: { kind: Kind; id: string }) => (file: FileOf) => file.kind === thing.kind && file.id === thing.id
  const left = had.filter((file) => !has.some((one) => one.path === file.path && isOf(file)(one)))
  const closed = [...had, ...has].filter(({ isClosed }) => isClosed)
  return [
    ...gone.flatMap((one) => [...had, ...has].filter(isOf(one)).map(({ path }) => ({ personId: one.personId, path }))),
    ...[...left, ...closed].map(({ path }) => ({ personId: null, path })),
  ]
}

async function filesOf(db: DatabasePort, things: readonly Seen[]): Promise<FileOf[]> {
  const found: FileOf[] = []
  for (const kind of new Set(things.map((thing) => thing.kind))) {
    const { files } = KINDS[kind]
    if (files === null) continue
    const ids = things.filter((thing) => thing.kind === kind).map(({ id }) => id)
    found.push(
      ...(await db.query<FileOf>(
        `select '${kind}' as kind, gone.id, file.path,
                exists (select 1 from media where media.path = file.path and ${isClosedFile}) as "isClosed" from unnest($1::uuid[]) as gone (id)
           cross join lateral (${files}) as file (path) where file.path is not null`,
        [ids],
      )),
    )
  }
  return found
}

const keyOf = ({ kind, id, personId }: Sees) => `${kind} ${id} ${personId}`

function without(some: Sees[], others: Sees[]): Sees[] {
  const known = new Set(others.map(keyOf))
  return some.filter((one) => !known.has(keyOf(one)))
}

/** Now, or with what the clock opens in a moment: somebody may see that before the change ends. */
type When = 'now' | 'soon'

async function whoSees(
  db: DatabasePort,
  things: readonly Seen[],
  when: When,
  only: PersonId | null = null,
): Promise<Sees[]> {
  const found: Sees[] = []
  for (const kind of new Set(things.map((thing) => thing.kind))) {
    const { from, people, sees, soon = sees } = KINDS[kind]
    const some = things.filter((thing) => thing.kind === kind)
    const now = some.flatMap((thing) => (thing.kind === 'letter' ? [thing.now.toISOString()] : []))[0]
    found.push(
      ...(await db.query<Sees>(
        `select '${kind}' as kind, ${kind}.id, watcher.id as "personId"
           from ${from} join person watcher on watcher.id in (${people})
          where ${kind}.id = any($1::uuid[]) 
            and ($2::uuid is null or watcher.id = $2) and ${when === 'soon' ? soon : sees}`,
        [some.map(({ id }) => id), only, ...(now === undefined ? [] : [now])],
      )),
    )
  }
  return found
}

/** A story takes its question, the replies, what is read aloud of it and its words along. */
async function withWhatHangsOn(tx: DatabasePort, things: readonly Seen[]): Promise<Seen[]> {
  const turns = things.filter(({ kind }) => kind === 'turn').map(({ id }) => id)
  if (turns.length === 0) return [...things]
  const more = await tx.query<{ kind: 'thread' | 'turn' | 'reading' | 'word'; id: string }>(
    `with told as (select id, thread_id from turn where thread_id in (select thread_id from turn where id = any($1::uuid[])))
     select 'turn' as kind, id from told
     union all select distinct 'thread', thread_id from told
     union all select 'reading', id from reading where turn_id in (select id from told)
     union all select 'word', id from kept_word where turn_id in (select id from told)`,
    [turns],
  )
  return [...things.filter(({ kind }) => kind !== 'turn'), ...more]
}

async function tellGone(tx: DatabasePort, lost: Sees[]): Promise<void> {
  if (lost.length === 0) return
  await tx.query(
    `insert into change (person_id, what, kind, thing_id)
     select person_id, 'gone', kind, gone.id from unnest($1::uuid[], $2::text[], $3::uuid[]) as gone (person_id, kind, id)
       join person on person.id = person_id where login_id is not null`,
    [lost.map(({ personId }) => personId), lost.map(({ kind }) => kind), lost.map(({ id }) => id)],
  )
}

/** The minute's own work tells of what only the clock opens: see core/changes. */
async function tellOpened(tx: DatabasePort, opened: Sees[]): Promise<void> {
  if (opened.length === 0) return
  await tellNew(
    tx,
    opened.map(({ personId }) => personId),
  )
  for (const kind of ['post', 'memory'] as const) {
    const ids = opened.filter((one) => one.kind === kind).map(({ id }) => id)
    if (ids.length === 0) continue
    await tx.query(
      `update ${kind}_circle set told_at = now()
        where ${kind}_id = any($1::uuid[]) and told_at is null and shared_at <= now()`,
      [ids],
    )
  }
}

async function noteLost(tx: DatabasePort, lost: Lost[]): Promise<void> {
  if (lost.length === 0) return
  losses.set(tx, [...(losses.get(tx) ?? []), ...lost])
  await endLinks(tx, lost)
}

/** Every file that one of them holds a link to, and may not open any more this way, has to go somewhere else. */
async function endLinks(db: DatabasePort, lost: Lost[]): Promise<void> {
  await db.query(
    `insert into file_place (path, place, move_wanted_at)
     select distinct held.path, held.path, now() from file_link held
       join unnest($1::uuid[], $2::text[]) as gone (person_id, path)
         on coalesce(gone.person_id, held.person_id) = held.person_id and coalesce(gone.path, held.path) = held.path
      where held.until > now() order by held.path
     on conflict (path) do update set move_wanted_at = excluded.move_wanted_at`,
    [lost.map(({ personId }) => personId), lost.map(({ path }) => path)],
  )
}
