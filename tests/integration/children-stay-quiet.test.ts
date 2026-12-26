import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NOTHING, watches } from '../support/calm'
import type { Changes } from '../support/calm'
import { removeChild, updateChild } from '../support/children'
import { relativeIn } from '../support/circles'
import type { Someone } from '../support/circles'
import { sendLetter } from '../support/letters'
import {
  allowChild,
  askParent,
  becomeParent,
  BUJJI,
  keepChildOut,
  keepOutChildren,
  stepBack,
  takeBackAsking,
  twoCircles,
} from '../support/parents'
import type { TwoCircles } from '../support/parents'
import { must } from '../support/people'
import { block, DOUBTFUL, holdBack, report } from '../support/safety'
import { childs, inviteAs, removeMyTag, seeMyTag, setMyTag } from '../support/tags'
import { writes } from '../support/timelines'

/** SPEC 30.9, 30.12 and 27.11: whoever can't see something of a child doesn't hear either that anything happened. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

let family: TwoCircles
beforeEach(async () => {
  family = await twoCircles()
})

/** What each of them hears while this happens. */
async function heardBy(who: Someone[], happens: () => Promise<unknown>): Promise<Changes[]> {
  await family.world.settle()
  const all = await Promise.all(who.map(({ call }) => watches(call)))
  await happens()
  await family.world.settle()
  await family.world.tick()
  return Promise.all(all.map((hears) => hears()))
}
async function isQuiet(who: Someone[], happens: () => Promise<unknown>) {
  for (const heard of await heardBy(who, happens)) expect(heard).toMatchObject(NOTHING)
}

describe('of a child who is allowed nowhere yet, nobody but the parents hears', () => {
  it('a new profile, a new nickname, and that it is gone', async () => {
    const { meera, arjun, appa, suresh, circle, child } = family
    await isQuiet([arjun, appa, suresh], () => meera.call('createChild', { circleId: circle.id, ...BUJJI } as never))
    await isQuiet([arjun, appa, suresh], async () => {
      must(await updateChild(meera.call, child.id, { name: 'Chinna', ageBand: '4-6' }))
      must(await keepChildOut(meera.call, child.id, circle))
      must(await removeChild(meera.call, child.id))
    })
  })

  it('that somebody is asked, says yes and steps back, or isn’t asked any more', async () => {
    const { meera, arjun, appa, suresh, child } = family
    await isQuiet([appa, suresh], async () => {
      must(await askParent(meera.call, child.id, arjun))
      must(await takeBackAsking(meera.call, child.id, arjun))
      must(await askParent(meera.call, child.id, arjun))
      must(await becomeParent(arjun.call, child.id))
      must(await stepBack(arjun.call, child.id))
    })
  })

  it('one yes of two, or that it is taken back', async () => {
    const { meera, arjun, appa, circle, child } = family
    must(await askParent(meera.call, child.id, arjun))
    must(await becomeParent(arjun.call, child.id))
    await isQuiet([appa], async () => {
      must(await allowChild(meera.call, child.id, circle))
      must(await allowChild(meera.call, child.id, circle))
      must(await keepChildOut(meera.call, child.id, circle))
      must(await keepChildOut(arjun.call, child.id, circle))
    })
    const [heard] = await heardBy([appa], async () => {
      for (const { call } of [meera, arjun]) must(await allowChild(call, child.id, circle))
    })
    expect(heard).toMatchObject({ hasNew: true })
  })
})

describe('of a child who is allowed', () => {
  beforeEach(async () => {
    must(await allowChild(family.meera.call, family.child.id, family.circle))
  })

  it('nobody hears the same yes again, or of another circle', async () => {
    const { meera, arjun, appa, circle, cousins, child } = family
    await isQuiet([arjun, appa], async () => must(await allowChild(meera.call, child.id, circle)))
    await isQuiet([appa], async () => {
      must(await allowChild(meera.call, child.id, cousins))
      must(await keepChildOut(meera.call, child.id, cousins))
    })
  })

  it('another nickname is heard only by whoever has something on their screen that was made for the child', async () => {
    const { meera, arjun, appa, suresh, circle, child } = family
    const rename = (name: string) => async () => {
      must(await updateChild(meera.call, child.id, { name, ageBand: '4-6' }))
    }
    await isQuiet([arjun, appa, suresh], rename('Chinna'))
    // Held, so nobody sees it.
    await writes(meera.call, `Hers ${DOUBTFUL}`, [circle], { forChildId: child.id })
    await isQuiet([arjun, appa, suresh], rename('Kutti'))
    await writes(meera.call, 'Hers', [circle], { forChildId: child.id })
    const [heard, elsewhere] = await heardBy([appa, suresh], rename('Bujji'))
    expect(heard).toMatchObject({ hasNew: true })
    expect(elsewhere).toMatchObject(NOTHING)
  })

  it('somebody who left hears nothing of a letter for the child that never reached them', async () => {
    const { world, meera, appa, circle, child } = family
    const letter = { to: { personId: appa.id }, text: `Hers ${DOUBTFUL}`, sendAs: 'now', forChildId: child.id }
    must(await sendLetter(meera.call, circle, letter))
    await world.db.query('update circle_member set removed_at = now() where person_id = $1', [appa.id])
    await isQuiet([appa], async () => must(await keepChildOut(meera.call, child.id, circle)))
  })
})

it('whoever is asked by somebody they blocked hears of nothing, also not that the profile has gone', async () => {
  const { meera, arjun, child } = family
  must(await block(arjun.call, meera))
  await isQuiet([arjun], async () => {
    must(await askParent(meera.call, child.id, arjun))
    must(await updateChild(meera.call, child.id, { name: 'Chinna', ageBand: '4-6' }))
    must(await removeChild(meera.call, child.id))
  })
})

it('a circle that is made one without children sounds the same, whether or not a child was about to come', async () => {
  const { meera, arjun, appa, suresh, circle, child } = family
  const alone = () => keepOutChildren(arjun.call, circle)
  const strip = ({ startAnew, gone, hasNew }: Changes) => ({ startAnew, gone, hasNew })
  const without = (await heardBy([arjun, appa], alone)).map(strip)
  must(await keepOutChildren(arjun.call, circle, false))
  // Meera has said yes, and Suresh, whom nobody there knows of, hasn't.
  must(await askParent(meera.call, child.id, suresh))
  must(await becomeParent(suresh.call, child.id))
  must(await allowChild(meera.call, child.id, circle))
  expect((await heardBy([arjun, appa], alone)).map(strip)).toEqual(without)
})

describe('a tag that nobody else could read', () => {
  it('goes unheard while it is looked at, and once it was held', async () => {
    const { meera, arjun, appa, circle } = family
    const release = holdBack(family)
    await isQuiet([arjun, appa], async () => {
      must(await setMyTag(meera.call, circle, { words: 'Kutti' }))
      must(await removeMyTag(meera.call, circle))
      release()
    })
    await isQuiet([arjun, appa], async () => {
      must(await setMyTag(meera.call, circle, { words: `Bad ${DOUBTFUL}` }))
      await family.world.settle()
      must(await removeMyTag(meera.call, circle))
    })
  })

  it('goes unheard once two had it closed', async () => {
    const { world, meera, arjun, appa, circle } = family
    const kavya = await relativeIn(world, circle, 'Kavya')
    must(await setMyTag(meera.call, circle, { words: 'Kutti' }))
    await world.settle()
    const { tag } = must(await seeMyTag(meera.call, circle))
    for (const { call } of [arjun, appa]) must(await report(call, { kind: 'tag', id: tag?.id } as never, 'other'))
    await isQuiet([arjun, appa, kavya], async () => must(await removeMyTag(meera.call, circle)))
  })

  it('or that was only suggested, is for whoever it was suggested to', async () => {
    const { world, meera, arjun, appa, suresh, circle, child } = family
    must(await allowChild(meera.call, child.id, circle))
    await isQuiet([appa, suresh], async () =>
      must(await inviteAs(arjun.call, circle, 'Kavya', childs(child.id, 'aunt'))),
    )
    const lakshmi = await relativeIn(world, circle, 'Lakshmi')
    const suggest = `insert into tag (circle_id, person_id, is_suggestion, what, of_child_id) values ($1, $2, true, 'aunt', $3)`
    await world.db.query(suggest, [circle.id, lakshmi.id, child.id])
    await isQuiet([arjun, appa, meera], async () => must(await removeMyTag(lakshmi.call, circle)))
  })
})
