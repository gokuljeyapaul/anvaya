import { contract } from '@anvaya/shared'
import type { EndpointName } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { NOTHING, WAIT, waitIsOver, watches } from '../support/calm'
import { updateChild } from '../support/children'
import { leaveCircle, removeMember, setRole } from '../support/circles'
import { asks, seeThread } from '../support/conversations'
import { sendLetter } from '../support/letters'
import {
  allowChild,
  askParent,
  becomeParent,
  bothParents,
  childrenIn,
  keepChildOut,
  stepBack,
  twoCircles,
} from '../support/parents'
import type { TwoCircles } from '../support/parents'
import { must } from '../support/people'
import { BAD, NOT_FOUND } from '../support/safety'
import { childs, members, removeMyTag, seeMyTag, setMyTag, tagSeen, takeOutTag } from '../support/tags'
import { writes } from '../support/timelines'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: TwoCircles
beforeEach(async () => {
  family = await twoCircles()
})

/** Everything there is to read, asked with every id of the other circle and with their own. */
async function readsEverything(call: Call, ids: Record<string, string[]>): Promise<string> {
  const reads = (Object.keys(contract) as EndpointName[]).filter((name) => contract[name].method === 'GET')
  const answers: string[] = []
  for (const name of reads) {
    const params = [...contract[name].path.matchAll(/:(\w+)/g)].map(([, param = '']) => param)
    let inputs: Record<string, string>[] = [{}]
    for (const param of params) {
      inputs = inputs.flatMap((input) => (ids[param] ?? [crypto.randomUUID()]).map((id) => ({ ...input, [param]: id })))
    }
    for (const input of inputs) answers.push(`${name} ${JSON.stringify(await call(name, input as never))}`)
  }
  return answers.join('\n')
}

describe('what is said in one circle', () => {
  it('is nowhere for somebody who is only in another, whatever they ask for', async () => {
    const { world, arjun, meera, appa, suresh, circle, cousins, child } = family
    must(await allowChild(meera.call, child.id, circle))
    must(await setMyTag(arjun.call, circle, { words: 'Chotu' }))
    must(await setMyTag(appa.call, circle, childs(child.id, 'grandfather')))
    must(await setMyTag(meera.call, circle, members(arjun.id, 'wife')))
    const post = await writes(meera.call, 'A drawing', [circle], { forChildId: child.id })
    const letter = must(await sendLetter(meera.call, circle, { to: 'everyone', text: 'For all', forChildId: child.id }))
    await world.settle()
    const ids = {
      circleId: [circle.id, cousins.id],
      personId: [arjun.id, meera.id, appa.id],
      childId: [child.id],
      postId: [post],
      letterId: [letter.id],
    }
    // Whoever is there does read it all, so the questions are the right ones.
    const there = await readsEverything(appa.call, ids)
    for (const word of ['Bujji', 'Chotu', 'grandfather', 'wife']) expect(there).toContain(word)
    const elsewhere = await readsEverything(suresh.call, ids)
    for (const word of ['Bujji', 'Chotu', 'grandfather', 'wife', child.id]) expect(elsewhere).not.toContain(word)
  })

  it('isn’t to be guessed from when something happened: a circle where the child isn’t allowed hears nothing', async () => {
    const { arjun, meera, suresh, circle, cousins, child } = family
    await bothParents(family, [circle])
    // One yes of two: nobody there knows of a child yet.
    must(await allowChild(meera.call, child.id, cousins))
    const hears = await watches(suresh.call)
    must(await updateChild(meera.call, child.id, { name: 'Chellam', ageBand: '4-6' }))
    must(await keepChildOut(arjun.call, child.id, circle))
    must(await keepChildOut(meera.call, child.id, cousins))
    must(await stepBack(arjun.call, child.id))
    expect(await hears()).toMatchObject(NOTHING)
  })

  it('and isn’t told by a refusal: words that wait or were closed are as if there were none', async () => {
    const { world, meera, appa, circle } = family
    const none = await takeOutTag(meera.call, circle, appa.id)
    must(await setMyTag(appa.call, circle, { words: `This ${BAD}` }))
    await world.settle()
    expect(await takeOutTag(meera.call, circle, appa.id)).toEqual(none)
    expect(none).toEqual(NOT_FOUND)
    expect(must(await seeMyTag(appa.call, circle)).tag).toMatchObject({ check: { status: 'held' } })
  })
})

describe('a yes', () => {
  it('that was the only one missing counts once whoever hadn’t said it has stepped back, and the circle hears of it', async () => {
    const { arjun, meera, suresh, circle, cousins, child } = family
    await bothParents(family, [circle])
    must(await allowChild(meera.call, child.id, cousins))
    expect(must(await childrenIn(suresh.call, cousins)).items).toEqual([])
    const hears = await watches(suresh.call)
    must(await stepBack(arjun.call, child.id))
    expect(must(await childrenIn(suresh.call, cousins)).items).toMatchObject([{ name: 'Bujji' }])
    expect(await hears()).toMatchObject({ hasNew: true })
  })

  it('goes with whoever is taken out, and what they had said of the child with it', async () => {
    const { arjun, meera, appa, circle, child } = family
    await bothParents(family, [circle])
    must(await setMyTag(arjun.call, circle, childs(child.id)))
    must(await setMyTag(appa.call, circle, childs(child.id, 'grandfather')))
    must(await setRole(meera.call, circle, arjun.id, 'member'))
    must(await removeMember(meera.call, circle, arjun.id))
    expect(must(await childrenIn(appa.call, circle)).items).toEqual([])
    expect(await tagSeen(meera.call, circle, appa.id)).toBe('grandfather')
  })

  it('of somebody who was asked by one who has left the circle they shared is none any more', async () => {
    const { meera, suresh, cousins, child } = family
    must(await askParent(meera.call, child.id, suresh))
    must(await leaveCircle(suresh.call, cousins))
    expect(await becomeParent(suresh.call, child.id)).toEqual(NOT_FOUND)
    expect(await stepBack(suresh.call, child.id)).toEqual(NOT_FOUND)
  })

  it('lets a parent who steps back go on naming the child, as anybody there may, and only while the child is there', async () => {
    const { arjun, meera, circle, cousins, child } = family
    await bothParents(family, [circle, cousins])
    for (const home of [circle, cousins]) must(await setMyTag(arjun.call, home, childs(child.id)))
    must(await stepBack(arjun.call, child.id))
    must(await keepChildOut(meera.call, child.id, cousins))
    expect(await tagSeen(meera.call, circle, arjun.id)).toBe('Bujji’s dad')
    expect(await tagSeen(meera.call, cousins, arjun.id)).toBe('dad')
    must(await removeMyTag(arjun.call, cousins))
    expect(await setMyTag(arjun.call, cousins, childs(child.id))).toEqual(NOT_FOUND)
  })
})

it('a question that still waited when the child was kept out never opens, and nobody is told of one', async () => {
  const { world, arjun, meera, circle, child } = family
  world.change({ shareWaitMinutes: WAIT })
  must(await allowChild(meera.call, child.id, circle))
  const thread = await asks(meera, circle, arjun, 'Why is the sea salty?', child.id)
  await world.settle()
  must(await keepChildOut(meera.call, child.id, circle))
  const hears = await watches(arjun.call)
  await waitIsOver(world)
  expect(await seeThread(arjun.call, thread)).toEqual(NOT_FOUND)
  expect(must(await arjun.call('seeNews', {})).items).toEqual([])
  expect(await hears()).toMatchObject(NOTHING)
  const { rows } = await world.db.query(`select kind from event where thing_id = $1`, [thread.turns[0]?.id])
  expect(rows).toEqual([])
})
