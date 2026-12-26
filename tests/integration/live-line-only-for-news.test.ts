import { beforeEach, expect, it, vi } from 'vitest'
import { calmFamily, waitIsOver } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { updateChild } from '../support/children'
import {
  leaveCircle,
  newPerson,
  relativeIn,
  removeMember,
  setMemberCity,
  setRole,
  startAlone,
  updateProfile,
} from '../support/circles'
import type { Someone } from '../support/circles'
import { asks, says } from '../support/gatherings'
import { takeBack, writeTo, writeToAll } from '../support/letters'
import { opensLine, rings } from '../support/live-line'
import { changeMemory, createMemory, deleteMemory, put } from '../support/memories'
import { must } from '../support/people'
import { BAD, block, found, postOf, report } from '../support/safety'
import { changePost, deletePost, sharePost, unsharePost, writes } from '../support/timelines'

/** SPEC 28.5, asked the other way round: whoever is rung has to find something else than before. */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: CalmFamily
/** Meera has blocked Arjun, who doesn't know. Raman and Suresh have nothing against anybody. */
let suresh: Someone
let old: { shared: string; waits: string; hidden: string; memory: string; letter: string; thread: string }
beforeEach(async () => {
  family = await calmFamily()
  const { world, arjun, meera, appa, circle } = family
  suresh = await relativeIn(world, circle, 'Suresh')
  const shared = await writes(arjun.call, 'Our news', [circle])
  const memory = { title: 'Ours', text: null, happened: null, things: [put('post', shared)], circleIds: [circle.id] }
  const hidden = await writes(arjun.call, 'What nobody liked', [circle])
  const waits = await writes(arjun.call, 'Our secret')
  old = {
    shared,
    hidden,
    waits,
    memory: must(await createMemory(arjun.call, memory)).id,
    letter: must(
      await writeTo(arjun.call, circle, appa, 'Dear Appa', {
        at: new Date(Date.now() + 5 * 24 * 60 * 60_000).toISOString(),
      }),
    ).id,
    thread: must(await asks(arjun.call, circle, appa, 'Who sang?')).thread.id,
  }
  await waitIsOver(world)
  must(await sharePost(arjun.call, waits, circle))
  for (const { call } of [appa, suresh]) must(await report(call, postOf(hidden), 'other'))
  must(await block(meera.call, arjun))
  await world.settle()
  await world.tick()
  await world.settle()
})

const he = { language: 'en-IN', city: null, timeZone: null }
const ours = (things: string[]) => ({
  title: 'Ours, again',
  text: null,
  happened: null,
  things: things.map((id) => put('post', id)),
  circleIds: [family.circle.id],
})
/** What Arjun does, but for the last few. */
const DONE: Record<string, () => Promise<unknown>> = {
  'posts something': () => writes(family.arjun.call, 'Something new', [family.circle]),
  'posts something that is held': () => writes(family.arjun.call, `This ${BAD}`, [family.circle]),
  'changes a post': async () => must(await changePost(family.arjun.call, old.shared, { text: 'Better news' })),
  'changes a post that still waits': async () => must(await changePost(family.arjun.call, old.waits, { text: 'Oh' })),
  'deletes a post that still waits': async () => must(await deletePost(family.arjun.call, old.waits)),
  'takes back a post': async () => must(await unsharePost(family.arjun.call, old.shared, family.circle)),
  'changes a post that all reported': async () =>
    must(await changePost(family.arjun.call, old.hidden, { text: 'Sorry' })),
  'deletes a post that all reported': async () => must(await deletePost(family.arjun.call, old.hidden)),
  'waits until his post opens': () => waitIsOver(family.world),
  'changes a memory': async () => must(await changeMemory(family.arjun.call, old.memory, ours([old.shared]))),
  'puts what waits in a memory': async () =>
    must(await changeMemory(family.arjun.call, old.memory, ours([old.shared, old.waits]))),
  'deletes a memory': async () => must(await deleteMemory(family.arjun.call, old.memory)),
  'writes a letter to all': async () => must(await writeToAll(family.arjun.call, family.circle, 'Dear all')),
  'takes back a letter': async () => must(await takeBack(family.arjun.call, old.letter)),
  'asks one of them': () => asks(family.arjun.call, family.circle, family.appa, 'Who danced?'),
  'asks whoever blocked him': () => asks(family.arjun.call, family.circle, family.meera, 'Hello?'),
  'asks for Meera’s child, or tries': () =>
    asks(family.arjun.call, family.circle, family.appa, 'Who?', { forChildId: family.childId }),
  'changes his name': async () => must(await updateProfile(family.arjun.call, { ...he, name: 'Arjun R' })),
  'changes his name to one that is held': async () =>
    must(await updateProfile(family.arjun.call, { ...he, name: `Arjun ${BAD}` })),
  'changes only his language': async () =>
    must(await updateProfile(family.arjun.call, { ...he, name: 'Arjun', language: 'ta-IN' })),
  'says where Raman lives, or tries': () =>
    setMemberCity(family.arjun.call, family.circle, family.appa.id, {
      city: { name: 'Chennai', country: 'IN' },
      timeZone: 'Asia/Kolkata',
    }),
  'makes Suresh one who runs it': async () => must(await setRole(family.arjun.call, family.circle, suresh.id, 'core')),
  'takes Suresh out': async () => must(await removeMember(family.arjun.call, family.circle, suresh.id)),
  leaves: async () => must(await leaveCircle(family.arjun.call, family.circle)),
  'does all that in another circle': async () => {
    const other = must(await startAlone(family.arjun.call, 'Friends'))
    must(await sharePost(family.arjun.call, old.waits, other))
    must(await sharePost(family.arjun.call, old.shared, other))
    await newPerson(family.world, 'Kavya')
  },
  'is answered by Raman': () => says(family.appa.call, old.thread, 'I did.'),
  'hears a new nickname for Meera’s child': async () =>
    must(await updateChild(family.meera.call, family.childId, { name: 'Chotu', ageBand: '4-6' })),
}

it.each(Object.keys(DONE))('nobody’s line rings for nothing when somebody %s', async (what) => {
  const { world, meera, appa, circle } = family
  const all = { meera, appa, suresh }
  const looks = async (one: Someone) => found(one.call, circle).catch(() => 'not in there any more')
  const before = new Map<string, string>()
  const heard = new Map<string, () => number>()
  for (const [name, one] of Object.entries(all)) {
    before.set(name, await looks(one))
    heard.set(name, rings(await opensLine(world, one.call)))
  }
  await DONE[what]?.()
  await world.settle()
  await world.tick()
  await world.settle()
  const forNothing: string[] = []
  for (const [name, one] of Object.entries(all)) {
    const isRung = (heard.get(name)?.() ?? 0) > 0
    if (isRung && (await looks(one)) === before.get(name)) forNothing.push(name)
  }
  expect(forNothing).toEqual([])
  expect(world.problems).toEqual([])
})
