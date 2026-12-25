import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AGE_BANDS,
  CHILDREN_MAX,
  createChild,
  KAVYA,
  NOT_FOUND,
  openView,
  previewFor,
  putOnShelf,
} from '../support/children'
import { atHome, seeCircles } from '../support/home'
import {
  removeChild,
  seeChildren,
  seeShelf,
  seeView,
  shelves,
  tellsAStory,
  updateChild,
  withAChild,
} from '../support/children'
import type { Household } from '../support/children'
import { leaveCircle, membersOf, PASSWORD, relativeIn, removeMember, setRole, startAlone } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { asPrinted, daysPass, everything } from '../support/housekeeping'
import { writeTo } from '../support/letters'
import { ask, must, QUESTION } from '../support/people'
import { expectProblem } from '../support/problems'
import { voiceConsent } from '../support/products'
import { answerTo } from '../support/requests'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

let world: World
let family: Household
beforeEach(async () => {
  world = await createWorld()
  family = await withAChild(world)
})
const childrenOf = async (who: 'arjun' | 'meera') => must(await seeChildren(family[who].call)).items
/** Every row and file that still says something of the child. */
const traces = async () => {
  const rows = Object.values(await everything(world)).flat()
  return rows.filter((row) => row.includes(family.child.id) || row.includes(KAVYA.name) || row.includes('The tooth'))
}

describe('whose child it is', () => {
  it('only the one who made it knows of it, not even another core member', async () => {
    const { arjun, meera, circle, child, storyId } = family
    expect(await childrenOf('meera')).toEqual([{ id: child.id, circleId: circle.id, name: 'Kuttima', ageBand: '4-6' }])
    expect(await childrenOf('arjun')).toEqual([])
    const tries = [
      updateChild(arjun.call, child.id, { name: 'Mine', ageBand: '0-3' }),
      seeShelf(arjun.call, child.id),
      previewFor(arjun.call, child.id, storyId),
      putOnShelf(arjun.call, child.id, storyId, 'x'.repeat(64)),
      openView(arjun.call, child.id),
      removeChild(arjun.call, child.id),
    ]
    for (const refused of await Promise.all(tries)) expect(refused).toEqual(NOT_FOUND)
    expect(await childrenOf('meera')).toHaveLength(1)
    must(await seeCircles(arjun.call))
    expect(must(await seeShelf(meera.call, child.id)).items).toEqual([])
  })

  it('an ordinary member cannot make one', async () => {
    const kavya = await relativeIn(world, family.circle, 'Kavya')
    expect(await createChild(kavya.call, family.circle)).toEqual(NOT_FOUND)
  })

  it('can be given another nickname or age group', async () => {
    const { meera, child } = family
    must(await updateChild(meera.call, child.id, { name: 'Ammu', ageBand: AGE_BANDS[2] }))
    expect(await childrenOf('meera')).toMatchObject([{ name: 'Ammu', ageBand: '7-9' }])
  })
})

describe('how many one adult can keep', () => {
  const FULL = { ok: false, error: 'children_full' }
  const makesTheRest = async () => {
    for (let n = 1; n < CHILDREN_MAX; n += 1) must(await createChild(family.meera.call, family.circle))
  }

  it('is counted over all her circles, and has room again once one is removed', async () => {
    const { meera, circle, child } = family
    await makesTheRest()
    const cousins = must(await startAlone(meera.call, 'Cousins'))
    for (const home of [circle, cousins]) {
      const refused = await answerTo(world, meera.call, 'createChild', { circleId: home.id, ...KAVYA })
      await expectProblem(refused, 409, 'children_full')
    }
    expect(await childrenOf('meera')).toHaveLength(CHILDREN_MAX)
    must(await updateChild(meera.call, child.id, { name: 'Ammu', ageBand: AGE_BANDS[2] }))
    must(await removeChild(meera.call, child.id))
    must(await createChild(meera.call, cousins))
    expect(await createChild(meera.call, cousins)).toEqual(FULL)
  })

  it('says nothing about it to whoever can’t make one there, and holds up nobody else', async () => {
    const { arjun, meera, circle } = family
    await makesTheRest()
    must(await createChild(arjun.call, circle))
    const his = must(await startAlone(arjun.call, 'Office friends'))
    expect(await createChild(meera.call, his)).toEqual(NOT_FOUND)
  })
})

describe('a child is not somebody in the circle', () => {
  it('is in no list, and cannot be asked, written to or invited', async () => {
    const { arjun, meera, circle, child } = family
    for (const { call } of [arjun, meera]) {
      expect(JSON.stringify([await membersOf(call, circle), must(await atHome(call))])).not.toContain('Kuttima')
    }
    const childId = child.id as Household['appaId']
    const asked = { circleId: circle.id, tellerId: childId, question: QUESTION, withoutJoining: true }
    expect((await ask(meera.call, asked)).ok).toBe(false)
    expect((await writeTo(meera.call, circle, { id: childId }, 'Hello')).ok).toBe(false)
    const who = { kind: 'already_here', personId: childId } as const
    expect((await meera.call('invite', { circleId: circle.id, email: 'kid@example.com', who })).ok).toBe(false)
    expect(world.email.sent.map(({ to }) => to)).not.toContain('kid@example.com')
  })

  it('has nowhere to keep more than a nickname, an age group and whose they are', async () => {
    const { rows } = await world.db.query<{ name: string }>(
      `select column_name as name from information_schema.columns where table_name = 'child' order by 1`,
    )
    expect(rows.map(({ name }) => name)).toEqual(['age_band', 'circle_id', 'created_at', 'guardian_id', 'id', 'name'])
  })

  it('has no voice to copy: nobody can agree for them, whatever is written to the database', async () => {
    const yes = `insert into consent (person_id, kind, granted) values ($1, 'voice_cloning', true)`
    await expect(world.db.query(yes, [family.child.id])).rejects.toThrow()
    const db = { query: async (sql: string, params: unknown[]) => (await world.db.query(sql, params)).rows }
    expect(await voiceConsent(db as Parameters<typeof voiceConsent>[0], family.child.id)).toBeNull()
  })

  it('is never named to an AI, in an email or in a report', async () => {
    const asked: unknown[] = []
    for (const port of Object.values(world.ai).filter((one) => typeof one === 'object' && one !== null)) {
      for (const [name, work] of Object.entries(port as Record<string, unknown>)) {
        if (typeof work !== 'function') continue
        const listen = (...input: unknown[]) => {
          asked.push(...input)
          return (work as (...input: unknown[]) => unknown)(...input)
        }
        Object.assign(port, { [name]: listen })
      }
    }
    const { storyId } = await tellsAStory(world, family)
    await shelves(family.meera.call, family.child.id, storyId, 'For Kuttima')
    await world.settle()
    expect(asked.length).toBeGreaterThan(0)
    expect(asPrinted([asked, world.email.sent, world.problems])).not.toContain('Kuttima')
  })
})

describe('when the adult goes, so does everything kept for the child', () => {
  beforeEach(async () => {
    await shelves(family.meera.call, family.child.id, family.storyId)
    expect((await traces()).length).toBeGreaterThan(1)
  })

  it.each<[string, () => Promise<unknown>]>([
    ['removes the profile', () => removeChild(family.meera.call, family.child.id)],
    ['leaves the circle', () => leaveCircle(family.meera.call, family.circle)],
    ['is taken out', () => removeMember(family.arjun.call, family.circle, family.meera.id)],
    ['stops being a core member', () => setRole(family.arjun.call, family.circle, family.meera.id, 'member')],
    ['closes their account', () => closeAccount(family.meera.call, { password: PASSWORD })],
    [
      'sees the circle close',
      () => closeCircle(family.arjun.call, family.circle, family.circle.name, { password: PASSWORD }),
    ],
  ])('when the adult %s', async (_how, goes) => {
    const phone = world.browser()
    must(await phone('signIn', { email: 'meera@example.com', password: PASSWORD }))
    must(await openView(phone, family.child.id))
    expect(await goes()).toMatchObject({ ok: true })
    await world.settle()
    expect(await traces()).toEqual([])
    // The phone is in the child's hand, so it must not turn back into the adult's.
    expect(await seeView(phone)).toEqual({ ok: false, error: 'sign_in_required' })
    expect(await seeCircles(phone)).toEqual({ ok: false, error: 'sign_in_required' })
    expect(world.problems).toEqual([])
  })

  it('and coming back brings nothing back', async () => {
    const { arjun, meera, circle } = family
    must(await setRole(arjun.call, circle, meera.id, 'member'))
    must(await setRole(arjun.call, circle, meera.id, 'core'))
    expect(await childrenOf('meera')).toEqual([])
  })

  it('but a child of hers in another circle stays', async () => {
    const cousins = must(await startAlone(family.meera.call, 'Cousins'))
    const other = must(await createChild(family.meera.call, cousins))
    must(await leaveCircle(family.meera.call, family.circle))
    expect((await childrenOf('meera')).map(({ id }) => id)).toEqual([other.id])
  })

  it('and nothing stays behind when a clean-up closes a quiet circle, or all is wiped', async () => {
    const quiet = await createWorld({ keep: { quietCircles: 30 } })
    const { meera, child } = await withAChild(quiet)
    await daysPass(quiet, 40)
    await quiet.cleanUp()
    expect(JSON.stringify(await everything(quiet))).not.toContain(child.id)
    expect(must(await seeChildren(meera.call)).items).toEqual([])
    await quiet.wipe({ appName: 'anvaya' })
    expect(await traces()).toEqual([])
  })
})
