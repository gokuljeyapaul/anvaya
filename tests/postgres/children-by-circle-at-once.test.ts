import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { createChild } from '../support/children'
import { leaveCircle, newPerson, send, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { asks } from '../support/gatherings'
import { sendLetter } from '../support/letters'
import {
  allowChild,
  askParent,
  becomeParent,
  BUJJI,
  childrenIn,
  keepChildOut,
  keepOutChildren,
  seeParents,
  stepBack,
} from '../support/parents'
import { must } from '../support/people'
import { childs, setMyTag, tagSeen } from '../support/tags'
import { createPost, seesIn } from '../support/timelines'
import { realDatabase } from './support/database'
import { inLine } from './support/in-line'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'

const database = realDatabase()
type Change = () => Promise<Result<unknown>>

describe('children circle by circle, and two things at once', () => {
  let outside: Outside
  let arjun: Someone
  let meera: Someone
  let appa: Someone
  let circle: Circle
  /** Allowed in the circle. */
  let childId: string

  beforeEach(async () => {
    await database().pool.query('truncate person, circle cascade')
    outside = createOutside(database())
    const server = outside.startServer()
    arjun = await newPerson(server, 'Arjun')
    meera = await newPerson(server, 'Meera')
    appa = await newPerson(server, 'Raman')
    circle = must(await startAlone(meera.call, 'Raman family'))
    const add = `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'core')`
    for (const { id } of [arjun, appa]) await database().pool.query(add, [circle.id, id])
    childId = must(await createChild(meera.call, circle, BUJJI)).id
  })
  /** Two that wait for each other are ended by Postgres, and that is reported here. */
  afterEach(async () => {
    await outside.settle()
    expect(outside.problems).toEqual([])
  })

  async function atOnce(table: 'child' | 'circle', ...changes: Change[]) {
    const answers: Result<unknown>[] = []
    // In the order they were asked, whichever is back first.
    const keeps = (change: Change, place: number) => async () => {
      answers[place] = await change()
    }
    await inLine(database(), { table, id: table === 'child' ? childId : circle.id }, ...changes.map(keeps))
    return answers
  }
  const ends = () => keepChildOut(meera.call, childId, circle)

  it.each([true, false])('a post for the child as the yes is taken back isn’t there, first: %s', async (isFirst) => {
    const posts = () => createPost(meera.call, { text: 'Hers', circleIds: [circle.id], forChildId: childId })
    const answers = await atOnce('child', ...(isFirst ? [posts, ends] : [ends, posts]))
    expect(answers.map(({ ok }) => ok)).toEqual([true, isFirst])
    expect(await seesIn(arjun.call, circle)).toEqual([])
  })

  it.each([true, false])('a yes as the circle becomes one without children is gone, first: %s', async (isFirst) => {
    must(await ends())
    const allows = () => allowChild(meera.call, childId, circle)
    const without = () => keepOutChildren(arjun.call, circle)
    const answers = await atOnce('circle', ...(isFirst ? [allows, without] : [without, allows]))
    expect(answers.map(({ ok }) => ok)).toEqual([true, isFirst])
    must(await keepOutChildren(arjun.call, circle, false))
    expect(must(await childrenIn(arjun.call, circle)).items).toEqual([])
  })

  it.each([true, false])(
    'an answer as the child is kept out is a story or nothing at all, first: %s',
    async (isFirst) => {
      const about = { forChildId: childId }
      const { id } = must(await asks(meera.call, circle, appa, 'Who sang?', about)).thread
      await database().pool.query('update turn set opens_at = null')
      await outside.settle()
      const said = { kind: 'text', text: 'It was Paati.' } as const
      const answers = () => send(appa.call, 'reply', { threadId: id, said })
      const line = { table: 'thread', id } as const
      const result: Result<unknown>[] = []
      const keeps = (change: Change, place: number) => async () => {
        result[place] = await change()
      }
      await inLine(database(), line, ...(isFirst ? [answers, ends] : [ends, answers]).map(keeps))
      expect(result.map(({ ok }) => ok)).toEqual([true, isFirst])
      const { rows } = await database().pool.query("select 1 from turn where kind = 'story'")
      expect(rows).toHaveLength(isFirst ? 1 : 0)
    },
  )

  it('two people who are asked at the same moment aren’t both the second parent', async () => {
    const asks = (one: Someone) => () => askParent(meera.call, childId, one)
    const answers = await atOnce('child', asks(arjun), asks(appa))
    expect(answers).toMatchObject([{ ok: true }, { ok: false, error: 'parents_full' }])
    expect(must(await seeParents(meera.call, childId)).items).toHaveLength(2)
  })

  it('two parents who step back at the same moment don’t leave the child to nobody', async () => {
    must(await askParent(meera.call, childId, arjun))
    must(await becomeParent(arjun.call, childId))
    const steps = (one: Someone) => () => stepBack(one.call, childId)
    const answers = await atOnce('child', steps(meera), steps(arjun))
    expect(answers).toMatchObject([{ ok: true }, { ok: false, error: 'last_parent' }])
  })

  it.each([true, false])('a tag as the yes is taken back doesn’t keep the nickname, first: %s', async (isFirst) => {
    const says = () => setMyTag(appa.call, circle, childs(childId, 'grandfather'))
    await atOnce('child', ...(isFirst ? [says, ends] : [ends, says]))
    expect(await tagSeen(arjun.call, circle, appa.id)).toBe(isFirst ? 'grandfather' : null)
  })

  it.each([true, false])('a letter for the child as the other parent leaves, first: %s', async (isFirst) => {
    must(await askParent(meera.call, childId, arjun))
    must(await becomeParent(arjun.call, childId, [circle]))
    const letter = { to: { personId: appa.id }, text: 'Look', sendAs: 'now', forChildId: childId } as const
    const writes = () => sendLetter(meera.call, circle, letter)
    const leaves = () => leaveCircle(arjun.call, circle)
    const answers = await atOnce('child', ...(isFirst ? [writes, leaves] : [leaves, writes]))
    // Once Arjun's yes has gone with them, the child isn't allowed there.
    expect(answers.map(({ ok }) => ok)).toEqual([true, isFirst])
  })
})
