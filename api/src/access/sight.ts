import type { CircleId, Gone, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'
import type { Kind } from './sight-kinds'
import { sightOf, whoSees } from './sight-looking'
import type { FileOf, Seen, Sees } from './sight-looking'

export type { Seen } from './sight-looking'

/** Who may no longer open what. Null means everybody, or everything. */
interface Lost {
  personId: PersonId | null
  path: string | null
}

/** Kept until the change is saved: see `afterEach`. */
const losses = new WeakMap<DatabasePort, Lost[]>()
/** Whose open screens have something to hear. Kept in the same way, because before that they could ask too early. */
const told = new WeakMap<DatabasePort, PersonId[]>()
/** What isn't a transaction. Noted on one of these, nobody would ever be rung, and no link would end. */
const outside = new WeakSet<DatabasePort>()

function onlyInside(tx: DatabasePort): void {
  if (outside.has(tx)) throw new Error('What somebody can see only changes in a transaction')
}

/**
 * The one place for everything that ends what somebody can see, or lets them see it. Whatever changes that happens
 * inside `change`, in a transaction that holds these things. Whoever saw one before and can't after it is told so on
 * their open screens, and their links to its files end. It asks the same rules as everything else, so nobody has to say
 * who that is. What hangs on a thing, as the replies on a story, is looked at with it. Somebody without an account has
 * no such screen, but may hold a private link, which plays a question.
 */
export async function whileWatched<T>(tx: DatabasePort, things: readonly Seen[], change: () => Promise<T>): Promise<T> {
  const all = await withWhatHangsOn(tx, things)
  const before = await sightOf(tx, all)
  const outcome = await change()
  const after = await sightOf(tx, all)
  // What only opens later was seen by nobody yet, however soon that is.
  const isOpen = await openByNow(tx, [...before.sees, ...after.sees])
  const [saw, see] = [before.sees.filter(isOpen), after.sees.filter(isOpen)]
  const gone = without(saw, see)
  noteLost(tx, lostFiles(gone, before.files, after.files))
  await tell(tx, gone, without(see, saw))
  return outcome
}

/** What opens before the change is saved can be seen for that moment, so it counts as open a little early. */
const A_MOMENT = 0.1

async function openByNow(tx: DatabasePort, seen: Sees[]): Promise<(one: Sees) => boolean> {
  if (seen.every(({ opens }) => opens === null)) return () => true
  const [clock] = await tx.query<{ now: number }>('select extract(epoch from clock_timestamp())::float8 as now')
  const now = (clock?.now ?? Infinity) + A_MOMENT
  return ({ opens }) => opens === null || opens <= now
}

/** For a change too big to list: a circle that closes, somebody who leaves. Their open screens clear everything. */
export async function startAnew(tx: DatabasePort, personIds: readonly PersonId[]): Promise<void> {
  const people = [...new Set(personIds)].toSorted()
  await write(
    tx,
    `insert into change (person_id, what)
     select id, 'everything' from person where id = any($1::uuid[]) and login_id is not null`,
    [people],
  )
  noteLost(
    tx,
    people.map((personId) => ({ personId, path: null })),
  )
}

/** Their open screens ask again. Nobody hears what it is. */
export async function tellNew(tx: DatabasePort, personIds: readonly PersonId[]): Promise<void> {
  await write(
    tx,
    `insert into change (person_id, what)
     select id, 'new' from person where id = any($1::uuid[]) and login_id is not null`,
    [personIds],
  )
}

/** For whoever may no longer open these files, though they lose nothing else. One that they still may, they ask for again. */
export function endLinksTo(tx: DatabasePort, personIds: readonly PersonId[], paths: string[] | 'all') {
  noteLost(
    tx,
    personIds.flatMap((personId) => (paths === 'all' ? [null] : paths).map((path) => ({ personId, path }))),
  )
}

/** Of an account that has closed, after everything else. The links they held go when the files move. */
export async function forgetScreensOf(tx: DatabasePort, person: PersonId): Promise<void> {
  await tx.query('delete from change where person_id = $1', [person])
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

/** Now. Nobody who can't see any of it is among them, because it is held, waits, or is hidden from them. */
export async function peopleWhoSee(db: DatabasePort, things: readonly Seen[]): Promise<PersonId[]> {
  return (await whoSees(db, things)).map(({ personId }) => personId)
}

/** Of these, what this person can see now. */
export async function stillSeen(db: DatabasePort, person: PersonId, things: readonly Seen[]): Promise<Gone[]> {
  const seen = await whoSees(db, things, person)
  return seen.map(({ kind, id }) => ({ kind, id }))
}

/**
 * Once a change is saved, open screens are rung before anything else. Whoever was just asking for a link may have got one
 * since we looked. So the links are looked for once more, and then the files move. No module can forget it, because every
 * transaction goes through here.
 */
export function afterEach(
  db: DatabasePort,
  { ring, move }: { ring: (people: PersonId[]) => void; move: () => void },
): DatabasePort {
  const all: DatabasePort = {
    query: (sql, params) => db.query(sql, params),
    async transaction(work) {
      let lost: Lost[] = []
      let people: PersonId[] = []
      const outcome = await db.transaction(async (tx) => {
        const done = await work(tx)
        lost = losses.get(tx) ?? []
        if (lost.length > 0) await endLinks(tx, lost)
        people = [...new Set(told.get(tx))]
        return done
      })
      if (people.length > 0) ring(people)
      if (lost.length > 0) {
        await endLinks(db, lost)
        move()
      }
      return outcome
    },
  }
  outside.add(all)
  return all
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

const keyOf = ({ kind, id, personId }: Sees) => `${kind} ${id} ${personId}`

function without(some: Sees[], others: Sees[]): Sees[] {
  const known = new Set(others.map(keyOf))
  return some.filter((one) => !known.has(keyOf(one)))
}

/**
 * A story takes its question, the replies, what is read aloud of it and its words along. The question may be in another
 * thread: whoever hears a side hears the one it was told under.
 */
async function withWhatHangsOn(tx: DatabasePort, things: readonly Seen[]): Promise<Seen[]> {
  const turns = things.filter(({ kind }) => kind === 'turn').map(({ id }) => id)
  if (turns.length === 0) return [...things]
  const more = await tx.query<{ kind: 'thread' | 'turn' | 'reading' | 'word'; id: string }>(
    `with near as (select thread.* from thread join turn on turn.thread_id = thread.id where turn.id = any($1::uuid[])),
          told as (select turn.id, thread_id from turn join thread on thread.id = turn.thread_id
                    where thread.gathering_id in (select gathering_id from near) or thread.id in (select told_under from near))
     select 'turn' as kind, id from told
     union all select distinct 'thread', thread_id from told
     union all select 'reading', id from reading where turn_id in (select id from told)
     union all select 'word', id from kept_word where turn_id in (select id from told)`,
    [turns],
  )
  return [...things.filter(({ kind }) => kind !== 'turn'), ...more]
}

/** In one statement. The minute's own work tells of what only the clock opens: see core/changes. */
async function tell(tx: DatabasePort, gone: Sees[], opened: Sees[]): Promise<void> {
  if (gone.length + opened.length === 0) return
  const open = (kind: 'post' | 'memory') => `
    update ${kind}_circle set told_at = now()
     where ${kind}_id in (select id from opened where kind = '${kind}') and told_at is null and shared_at <= clock_timestamp()`
  const columns = (some: Sees[]) => [
    some.map(({ personId }) => personId),
    some.map(({ kind }) => kind),
    some.map(({ id }) => id),
  ]
  await write(
    tx,
    `with gone as (select * from unnest($1::uuid[], $2::text[], $3::uuid[]) as gone (person_id, kind, id)),
          opened as (select * from unnest($4::uuid[], $5::text[], $6::uuid[]) as opened (person_id, kind, id)),
          told_post as (${open('post')}), told_memory as (${open('memory')})
     insert into change (person_id, what, kind, thing_id)
       select person_id, 'gone', kind, gone.id from gone join person on person.id = person_id where login_id is not null
       union all
       select id, 'new', null, null from person where id in (select person_id from opened) and login_id is not null`,
    [...columns(gone), ...columns(opened)],
  )
}

/** Something for open screens to hear, and whose they are. */
async function write(tx: DatabasePort, sql: string, params: unknown[]): Promise<void> {
  onlyInside(tx)
  const people = await tx.query<{ id: PersonId }>(`${sql} returning person_id as id`, params)
  told.set(tx, [...(told.get(tx) ?? []), ...people.map(({ id }) => id)])
}

/** Ended all at once when the change is done, and in one order, so two changes never wait for each other's files. */
function noteLost(tx: DatabasePort, lost: Lost[]): void {
  onlyInside(tx)
  if (lost.length > 0) losses.set(tx, [...(losses.get(tx) ?? []), ...lost])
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
