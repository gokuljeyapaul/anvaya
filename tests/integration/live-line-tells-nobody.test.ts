import { beforeEach, expect, it, vi } from 'vitest'
import { calmFamily, waitIsOver } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { openView, seeShelf } from '../support/children'
import { PASSWORD } from '../support/circles'
import { asks, says } from '../support/gatherings'
import { writeTo } from '../support/letters'
import { opensLine, rings } from '../support/live-line'
import { createMemory, deleteMemory, put } from '../support/memories'
import { must } from '../support/people'
import { block, dispute, heldPost, postOf, report, seeReports, takeBackReport, unblock } from '../support/safety'
import { seePost, seeTimeline, sharePost, unsharePost, writes } from '../support/timelines'

/** SPEC 28.5: what the number of rings would tell somebody who may not know. */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: CalmFamily
/** Arjun's, which everybody in the circle reads. */
let postId: string
beforeEach(async () => {
  family = await calmFamily()
  postId = await writes(family.arjun.call, 'Our news', [family.circle])
  await family.world.settle()
})

const reportsAndTakesBack = async () => {
  must(await report(family.meera.call, postOf(postId), 'other'))
  const [mine] = must(await seeReports(family.meera.call)).items
  must(await takeBackReport(family.meera.call, mine?.id ?? ''))
}
const memory = (id: string) => ({ title: 'Mine', text: null, happened: null, things: [put('post', id)], circleIds: [] })

/** What Meera, or somebody before, does. Neither Arjun, whose things these are, nor Raman may learn of it. */
const DONE: Record<string, () => Promise<unknown>> = {
  'reads their post and the timeline': async () => {
    must(await seePost(family.meera.call, postId))
    must(await seeTimeline(family.meera.call))
  },
  'reports their post': async () => must(await report(family.meera.call, postOf(postId), 'other')),
  'reports their post as a threat': async () => must(await report(family.meera.call, postOf(postId), 'threats')),
  'reports their post, and takes it back': reportsAndTakesBack,
  'keeps their post in a private memory, and takes it out': async () => {
    const { id } = must(await createMemory(family.meera.call, memory(postId)))
    must(await deleteMemory(family.meera.call, id))
  },
  'shares something that waits, and thinks better of it': async () => {
    const mine = await writes(family.meera.call, 'My secret')
    must(await sharePost(family.meera.call, mine, family.circle))
    await family.world.settle()
    must(await unsharePost(family.meera.call, mine, family.circle))
  },
  'shares a memory with their post in it, which waits': async () => {
    const { id } = must(await createMemory(family.meera.call, memory(postId)))
    must(await family.meera.call('seeMemorySharing' as never, { memoryId: id, circleId: family.circle.id } as never))
  },
  'writes something that is held, and disputes it': async () => {
    const id = await heldPost({ ...family, arjun: family.meera })
    must(await dispute(family.meera.call, postOf(id)))
  },
  'looks at the child’s shelf, and hands the phone over': async () => {
    must(await seeShelf(family.meera.call, family.childId))
    must(await openView(family.meera.call, family.childId))
  },
}

it.each(Object.keys(DONE))('nobody else’s line rings when somebody %s', async (what) => {
  const { world, arjun, appa } = family
  const [his, others] = [rings(await opensLine(world, arjun.call)), rings(await opensLine(world, appa.call))]
  await DONE[what]?.()
  await world.settle()
  await world.tick()
  await world.settle()
  expect({ his: his(), others: others() }).toEqual({ his: 0, others: 0 })
})

it('whoever is blocked hears no ring for it, nor when it ends, if they lost nothing', async () => {
  const { world, arjun, meera } = family
  const his = rings(await opensLine(world, arjun.call))
  must(await block(meera.call, arjun))
  await world.settle()
  must(await unblock(meera.call, arjun))
  await world.settle()
  await world.tick()
  expect(his()).toBe(0)
})

it('a letter from somebody they blocked rings nobody, not even them', async () => {
  const { world, arjun, meera, appa, circle } = family
  must(await block(meera.call, arjun))
  await world.settle()
  const [hers, others] = [rings(await opensLine(world, meera.call)), rings(await opensLine(world, appa.call))]
  await writeTo(arjun.call, circle, meera, 'Hello?')
  await world.settle()
  await waitIsOver(world)
  expect({ hers: hers(), others: others() }).toEqual({ hers: 0, others: 0 })
})

it('what waited opens for everybody at once, but not for whoever blocked its author meanwhile', async () => {
  const { world, arjun, meera, appa, circle } = family
  const waits = await writes(arjun.call, 'Our secret')
  must(await sharePost(arjun.call, waits, circle))
  must(await block(meera.call, arjun))
  await world.settle()
  const [hers, others] = [rings(await opensLine(world, meera.call)), rings(await opensLine(world, appa.call))]
  await waitIsOver(world)
  expect({ hers: hers(), others: others() > 0 }).toEqual({ hers: 0, others: true })
})

it('whoever reported a post hears no ring for anything that becomes of it', async () => {
  const { world, arjun, meera, circle } = family
  must(await report(meera.call, postOf(postId), 'other'))
  await world.settle()
  const hers = rings(await opensLine(world, meera.call))
  must(await unsharePost(arjun.call, postId, circle))
  await world.settle()
  expect(hers()).toBe(0)
})

it('a question to one person rings nobody else, and its answer only who may hear it', async () => {
  const { world, arjun, meera, appa, circle } = family
  const others = rings(await opensLine(world, meera.call))
  const { thread } = must(await asks(arjun.call, circle, appa, 'Who sang?'))
  await world.settle()
  expect(others()).toBe(0)
  await says(appa.call, thread.id, 'I did.')
  await world.settle()
  const reads = JSON.stringify(await meera.call('seeThreads', { circleId: circle.id })).includes(thread.id)
  expect(others() > 0).toBe(reads)
})

it('somebody else who signs in on the same phone doesn’t leave the line of who was there', async () => {
  const { world, meera } = family
  const line = await opensLine(world, meera.call)
  must(await meera.call('signIn', { email: 'arjun@example.com', password: PASSWORD }))
  await world.settle()
  expect(line.isOpen).toBe(false)
})

it('a question from somebody they blocked rings nobody either', async () => {
  const { world, arjun, meera, circle } = family
  must(await block(meera.call, arjun))
  await world.settle()
  const hers = rings(await opensLine(world, meera.call))
  await asks(arjun.call, circle, meera, 'Hello?')
  await world.settle()
  await world.tick()
  expect(hers()).toBe(0)
})

/** Their own line rings the same, whatever others did in secret. Otherwise they could find out by counting. */
it.each(['blocked them', 'reported them'])('somebody hears the same rings after another person %s', async (what) => {
  async function ringsOf(isSo: boolean): Promise<number[]> {
    const { world, arjun, meera, circle } = await calmFamily()
    const first = await writes(arjun.call, 'Our news', [circle])
    await world.settle()
    if (isSo)
      must(await (what === 'blocked them' ? block(meera.call, arjun) : report(meera.call, postOf(first), 'other')))
    await world.settle()
    const his = rings(await opensLine(world, arjun.call))
    const DOES = [
      () => writeTo(arjun.call, circle, meera, 'Hello?'),
      () => asks(arjun.call, circle, meera, 'Are you there?'),
      async () => sharePost(arjun.call, await writes(arjun.call, 'Something new'), circle),
      () => waitIsOver(world),
      () => unsharePost(arjun.call, first, circle),
    ]
    const heard: number[] = []
    for (const does of DOES) {
      await does()
      await world.settle()
      heard.push(his())
    }
    return heard
  }
  expect(await ringsOf(true)).toEqual(await ringsOf(false))
})
