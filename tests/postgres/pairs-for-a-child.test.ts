import type { Circle } from '@anvaya/shared'
import { beforeEach, expect, it, vi } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { createChild } from '../support/children'
import { leaveCircle, newPerson, removeMember, setRole, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { asks } from '../support/gatherings'
import { sendLetter } from '../support/letters'
import { allowChild, askParent, becomeParent, BUJJI, keepChildOut, keepOutChildren, stepBack } from '../support/parents'
import { must } from '../support/people'
import { childs, setMyTag } from '../support/tags'
import { createPost } from '../support/timelines'
import { realDatabase, transaction } from './support/database'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'

/** Every two of these at the same moment, each of them first once. */
const database = realDatabase()
vi.setConfig({ testTimeout: 580_000 })

let outside: Outside
let arjun: Someone
let meera: Someone
let appa: Someone
let circle: Circle
let childId: string

beforeEach(async () => {
  await database().pool.query('truncate person, circle cascade')
  outside = createOutside(database())
  const server = outside.startServer()
  arjun = await newPerson(server, 'Arjun')
  meera = await newPerson(server, 'Meera')
  appa = await newPerson(server, 'Raman')
})

/** Whoever says that they are a child's parent is asked first. */
async function family(hasTwo: boolean) {
  // The new names are still being looked at, and emptying tables under that would meet it in a deadlock.
  await outside.settle()
  await database().pool.query('truncate circle, child, guess cascade')
  circle = must(await startAlone(meera.call, 'Raman family'))
  const add = `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'core')`
  for (const { id } of [arjun, appa]) await database().pool.query(add, [circle.id, id])
  childId = must(await createChild(meera.call, circle, BUJJI)).id
  must(await askParent(meera.call, childId, arjun))
  if (!hasTwo) return
  must(await becomeParent(arjun.call, childId, [circle]))
}

const forChild = { mediaIds: [], forChildId: null as string | null }
const about = () => ({ ...forChild, forChildId: childId })
const CHANGES: Record<string, () => Promise<Result<unknown>>> = {
  posts: () => createPost(meera.call, { text: 'A step', happened: null, circleIds: [circle.id], ...about() }),
  writes: () => sendLetter(meera.call, circle, { to: { personId: appa.id }, text: 'Look', sendAs: 'post', ...about() }),
  asks: () => asks(meera.call, circle, appa, 'What did you play?', { forChildId: childId }),
  tags: () => setMyTag(appa.call, circle, childs(childId, 'grandfather')),
  allows: () => allowChild(meera.call, childId, circle),
  'keeps out': () => keepChildOut(meera.call, childId, circle),
  'the other keeps out': () => keepChildOut(arjun.call, childId, circle),
  'the other says yes for nowhere': () => becomeParent(arjun.call, childId, []),
  'steps back': () => stepBack(meera.call, childId),
  'the other steps back': () => stepBack(arjun.call, childId),
  leaves: () => leaveCircle(meera.call, circle),
  'is taken out': () => removeMember(arjun.call, circle, meera.id),
  'runs it no more': () => setRole(arjun.call, circle, meera.id, 'member'),
  'the other leaves': () => leaveCircle(arjun.call, circle),
  'without children': () => keepOutChildren(appa.call, circle),
}

/** Not each of them waits for the child's row, and some say no before. Then this only gives the first a start. */
async function atOnce(...names: string[]) {
  const under: Promise<unknown>[] = []
  await transaction(database().pool, async (tx) => {
    await tx.query('select 1 from child where id = $1 for update', [childId])
    for (const name of names) {
      under.push(CHANGES[name]?.() ?? Promise.resolve())
      await new Promise((goesOn) => setTimeout(goesOn, 40))
    }
  }).finally(() => Promise.allSettled(under))
  await Promise.all(under)
}

/** Where some parent never said yes, or there is no child or no parent in the circle. */
const NOT_ALLOWED = (child: string, home: string) => `(
  not exists (select 1 from guardian where child_id = ${child} and agreed_at is not null)
  or exists (select 1 from guardian where child_id = ${child} and agreed_at is not null and not exists (
    select 1 from child_circle where child_id = ${child} and circle_id = ${home} and person_id = guardian.person_id))
  or not exists (select 1 from guardian join circle_member using (person_id) where child_id = ${child}
     and agreed_at is not null and circle_id = ${home} and removed_at is null))`
const LEFT = {
  'a post is shared': `select 1 from post join post_circle on post_circle.post_id = post.id
     where child_id is not null and ${NOT_ALLOWED('post.child_id', 'post_circle.circle_id')}`,
  'a question can be read': `select 1 from turn join thread on thread.id = turn.thread_id
     where child_id is not null and not is_kept_back and ${NOT_ALLOWED('turn.child_id', 'thread.circle_id')}`,
  'a letter is on its way': `select 1 from letter where child_id is not null and not is_nameless
     and ${NOT_ALLOWED('letter.child_id', 'letter.circle_id')}`,
  'a tag names the child': `select 1 from tag where of_child_id is not null and ${NOT_ALLOWED('tag.of_child_id', 'tag.circle_id')}`,
  'a yes is kept by somebody who is no parent': `select 1 from child_circle where not exists (
     select 1 from guardian where child_id = child_circle.child_id and person_id = child_circle.person_id and agreed_at is not null)`,
  'a yes stands in a circle without children': `select 1 from child_circle join circle on circle.id = circle_id where without_children`,
  'a child has no parent': `select 1 from child where not exists (
     select 1 from guardian where child_id = child.id and agreed_at is not null)`,
}

async function wrongAfter(one: string, other: string): Promise<string[]> {
  for (const before of ['posts', 'writes', 'asks', 'tags']) await CHANGES[before]?.()
  await atOnce(one, other)
  await outside.settle()
  const bad = outside.problems.splice(0).map(String)
  for (const [what, sql] of Object.entries(LEFT)) if ((await database().pool.query(sql)).rowCount) bad.push(what)
  return bad.map((what) => `${one}, ${other}: ${what}`)
}

it.each([true, false])(
  'leaves nothing for the child where they aren’t allowed, with two parents: %s',
  async (hasTwo) => {
    const names = Object.keys(CHANGES)
    const pairs = names.flatMap((one) => names.filter((other) => other !== one).map((other) => [one, other] as const))
    const bad: string[] = []
    for (const [one, other] of pairs) {
      await family(hasTwo)
      bad.push(...(await wrongAfter(one, other)))
    }
    expect(bad).toEqual([])
  },
)

it('one parent can write a letter for the child while the other leaves, and neither waits for the other', async () => {
  await family(true)
  await atOnce('writes', 'the other leaves')
  await outside.settle()
  // Postgres ends one of two that wait for each other, and somebody hears that something went wrong.
  expect(outside.problems.map(String)).toEqual([])
})
