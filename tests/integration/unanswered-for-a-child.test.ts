import type { PersonId } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { send } from '../support/circles'
import { asks, handOver } from '../support/gatherings'
import { seeLetter, sendLetter } from '../support/letters'
import { minutesPass } from '../support/letter-drafts'
import {
  allowChild,
  askParent,
  becomeParent,
  childrenIn,
  keepChildOut,
  keepOutChildren,
  stepBack,
  twoCircles,
} from '../support/parents'
import type { TwoCircles } from '../support/parents'
import { must } from '../support/people'
import { dispute, found, onlyCase, openAgain, postOf, shutDown, twoAdmins, WAR } from '../support/safety'
import { childs, setMyTag, tagSeen } from '../support/tags'
import { changePost, createPost, seePost, writes } from '../support/timelines'

/** SPEC 30: a circle was closed for now while somebody became a parent, and they haven't answered for it yet. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })
const NOT_FOUND = { ok: false, error: 'not_found' }

let on: TwoCircles
let made: { post: string; landed: string; coming: string; question: string; linkUrl: string }
beforeEach(async () => {
  on = await twoCircles()
  const { world, meera, arjun, suresh, circle, cousins, child } = on
  const { first, second } = await twoAdmins(world)
  for (const home of [circle, cousins]) must(await allowChild(meera.call, child.id, home))
  const letter = { to: { personId: suresh.id }, forChildId: child.id }
  const kamala = { circleId: cousins.id, name: 'Kamala', callName: 'Paati', language: 'ta-IN' }
  const { id: paati } = must(await send<{ id: PersonId }>(meera.call, 'addMember', kamala))
  const about = { forChildId: child.id }
  const soon = new Date(Date.now() + 5 * 24 * 60 * 60_000).toISOString()
  const byLink = { ...about, withoutJoining: true }
  const question = must(await asks(meera.call, cousins, suresh, 'Which swing was it?', about)).thread.id
  made = {
    post: await writes(meera.call, 'Her first step', [cousins], about),
    landed: must(await sendLetter(meera.call, cousins, { ...letter, text: 'In hand' })).id,
    coming: must(await sendLetter(meera.call, cousins, { ...letter, text: 'On its way', sendAs: { at: soon } })).id,
    question,
    linkUrl: must(await asks(meera.call, cousins, { id: paati }, 'Which song was it?', byLink)).linkUrl,
  }
  must(await setMyTag(suresh.call, cousins, childs(child.id, 'uncle')))
  const war = await writes(arjun.call, WAR, [cousins])
  await world.settle()
  await world.tick()
  must(await dispute(arjun.call, postOf(war)))
  const { id } = await onlyCase(first.call)
  must(await askParent(meera.call, child.id, arjun))
  must(await shutDown(first.call, id, 'circle', 'now'))
  must(await becomeParent(arjun.call, child.id, [circle]))
  must(await openAgain(second.call, id, 'circle'))
  await world.settle()
})

const linkOpens = async () => (await on.world.browser(made.linkUrl)('seeQuestion', {})).ok
const daysPass = async () => {
  await minutesPass(on.world, 60 * 24 * 6)
  await on.world.tick()
}
/** Everything of the child's there, as Suresh and whoever holds the link find it. */
async function isThere() {
  const { suresh, cousins } = on
  return {
    listed: must(await childrenIn(suresh.call, cousins)).items.length === 1,
    post: (await seePost(suresh.call, made.post)).ok,
    coming: (await seeLetter(suresh.call, made.coming)).ok,
    question: (await send(suresh.call, 'seeThread', { threadId: made.question })).ok,
    tag: (await tagSeen(on.meera.call, cousins, suresh.id)) === 'Bujji’s uncle',
  }
}
const all = (is: boolean) => ({ listed: is, post: is, coming: is, question: is, tag: is })

describe('until then', () => {
  it('nobody else finds anything of the child there', async () => {
    const { suresh, cousins, child } = on
    await daysPass()
    expect(await isThere()).toEqual(all(false))
    const theirs = await found(suresh.call, cousins)
    for (const what of ['Bujji', child.id, 'first step', 'Which swing', 'On its way'])
      expect(theirs).not.toContain(what)
  })

  it('nobody opens a question for them by a private link', async () => {
    expect(await linkOpens()).toBe(false)
  })

  it('nothing new is made for them there', async () => {
    const { meera, arjun, suresh, cousins, child } = on
    const no = { ok: false, error: 'child_not_allowed_here' }
    const post = { text: 'Another', mediaIds: [], happened: null, circleIds: [cousins.id], forChildId: child.id }
    for (const { call } of [meera, arjun]) expect(await createPost(call, post)).toEqual(no)
    const letter = { to: { personId: suresh.id }, text: 'Another', forChildId: child.id }
    expect(await sendLetter(meera.call, cousins, letter)).toEqual(no)
    expect(await asks(meera.call, cousins, suresh, 'Another?', { forChildId: child.id })).toEqual(no)
    expect((await handOver(meera.call, made.question, arjun)).ok).toBe(false)
    expect((await setMyTag(suresh.call, cousins, childs(child.id, 'uncle'))).ok).toBe(false)
  })

  it('a post for them that is changed stays hidden, and one that is for nobody any more is there', async () => {
    const { world, meera, suresh, child } = on
    await changePost(meera.call, made.post, { text: 'Her very first step', forChildId: child.id })
    await world.settle()
    expect(await seePost(suresh.call, made.post)).toEqual(NOT_FOUND)
    must(await changePost(meera.call, made.post, { forChildId: null }))
    await world.settle()
    expect(must(await seePost(suresh.call, made.post))).not.toHaveProperty('forChild')
  })
})

describe('after that', () => {
  it.each(['says yes', 'steps back'])('it is all there again when the second parent %s', async (what) => {
    const { arjun, child, cousins } = on
    must(await (what === 'says yes' ? allowChild(arjun.call, child.id, cousins) : stepBack(arjun.call, child.id)))
    await daysPass()
    expect(await isThere()).toEqual(all(true))
    expect(await linkOpens()).toBe(true)
  })

  const NO: Record<string, () => Promise<unknown>> = {
    'the second parent says no': async () => must(await keepChildOut(on.arjun.call, on.child.id, on.cousins)),
    'the first parent says no': async () => must(await keepChildOut(on.meera.call, on.child.id, on.cousins)),
    'the circle is without children for a while': async () => {
      must(await keepOutChildren(on.meera.call, on.cousins))
      must(await keepOutChildren(on.meera.call, on.cousins, false))
    },
  }
  it.each(Object.keys(NO))('it is gone for good when %s, also after two new yeses', async (what) => {
    const { meera, arjun, child, cousins } = on
    await NO[what]?.()
    for (const { call } of [meera, arjun]) must(await allowChild(call, child.id, cousins))
    await daysPass()
    expect(await isThere()).toEqual({ ...all(false), listed: true })
    expect(await linkOpens()).toBe(false)
  })
})
