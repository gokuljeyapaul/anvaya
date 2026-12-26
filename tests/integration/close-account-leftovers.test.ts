import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { PASSWORD, seeProfile, setRole, updateProfile } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { hoursPass } from '../support/events'
import { aFamily } from '../support/family'
import type { Family } from '../support/family'
import { createChild } from '../support/children'
import { showsPage, startDraft } from '../support/letter-drafts'
import { closeWithPasskey, passkeyPerson, proofBy } from '../support/passkeys'
import { asPrinted, everything, expectNothingPrivate } from '../support/housekeeping'
import { appaIn, ARJUN, arjunStartsACircle, ask, FAMILY, must, QUESTION } from '../support/people'
import { createPost, seeCircleTimeline, seePost, sees, seeTimeline } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'

const UNANSWERED = 'What did the kitchen smell like?'
const MEERA = { email: 'meera@example.com', password: PASSWORD }
const WRONG = { ok: false, error: 'wrong_credentials' }
const whatIsLeft = async (world: World) => JSON.stringify(await everything(world))

describe('what stays when somebody closes their account', () => {
  let world: World
  let family: Family

  beforeEach(async () => {
    world = await createWorld()
    family = await aFamily(world)
    must(await setRole(family.arjun, family.circle, family.meera.id, 'core'))
    must(await setRole(family.arjun, family.cousins, family.meera.id, 'core'))
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  const threadsSeenBy = async (call: Call) => {
    const { items } = must(await seeCircleTimeline(call, family.circle))
    return new Set(items.flatMap(({ turn }) => (turn ? [turn.threadId] : [])))
  }

  it('keeps their question beside its answer, and takes away the ones nobody answered', async () => {
    const { arjun, appa, meera, circle, threadId } = family
    const { thread } = must(
      await ask(arjun, {
        circleId: circle.id,
        tellerId: meera.id,
        question: { kind: 'text', text: UNANSWERED },
        withoutJoining: false,
      }),
    )
    await world.settle()
    expect(await threadsSeenBy(meera.call)).toEqual(new Set([threadId, thread.id]))
    must(await closeAccount(arjun, { password: ARJUN.password }))
    await world.settle()

    for (const call of [appa, meera.call]) {
      const { turns } = must(await call('seeThread', { threadId }))
      expect(turns.map(({ kind }) => kind).slice(0, 2)).toEqual(['question', 'story'])
      expect(turns[0]?.text).toBe(QUESTION.text)
      expect(await threadsSeenBy(call)).toEqual(new Set([threadId]))
    }
    expect((await meera.call('seeThread', { threadId: thread.id })).ok).toBe(false)
    const left = await whatIsLeft(world)
    expect(left).not.toContain(UNANSWERED)
    expect(left).not.toContain(thread.id)
  })

  it('takes their name away everywhere, and says so by leaving it empty', async () => {
    const { arjun, appa, meera, circle, threadId } = family
    must(await updateProfile(arjun, { name: 'Thamarai', language: 'en-IN', city: null, timeZone: null }))
    const { id: arjunId } = must(await seeProfile(arjun))
    await world.db.query(
      `insert into call_name (circle_id, caller_id, person_id, name) values ($1, $2, $3, 'Thamarai anna')
       on conflict (circle_id, caller_id, person_id) do update set name = excluded.name`,
      [circle.id, meera.id, arjunId],
    )
    expect(await whatIsLeft(world)).toContain('Thamarai anna')
    must(await closeAccount(arjun, { password: ARJUN.password }))
    await world.settle()

    expect(await whatIsLeft(world)).not.toContain('Thamarai')
    for (const call of [appa, meera.call]) {
      for (const page of [await seeTimeline(call), await seeCircleTimeline(call, circle)]) {
        const theirs = must(page).items.filter(({ turn, kind }) => turn?.threadId === threadId && kind === 'question')
        expect(theirs.map(({ from }) => from.name)).toEqual([null])
      }
      const { members } = must(await call('seeCircle', { circleId: circle.id }))
      expect(members.map(({ id }) => id)).not.toContain(arjunId)
      expect(JSON.stringify(must(await atHome(call)))).not.toContain('Thamarai')
    }
    // Everyone else still has theirs.
    const others = must(await seeTimeline(appa)).items.flatMap(({ gathering }) => (gathering ? [gathering.latest] : []))
    expect(others.length).toBeGreaterThan(0)
    for (const { from } of others) expect(from.name).toMatch(/\w/)
  })

  it('leaves none of what only they had, though others keep an answer to their question', async () => {
    const { meera, circle } = family
    const kavya = await passkeyPerson(world, 'Kavya')
    await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'core')`, [
      circle.id,
      kavya.id,
    ])
    const question = { circleId: circle.id, tellerId: meera.id, question: QUESTION, withoutJoining: false }
    const { thread } = must(await ask(kavya.call, question))
    must(await meera.call('reply', { threadId: thread.id, said: { kind: 'text', text: 'You hid the key.' } }))
    must(await createChild(kavya.call, circle))
    must(await kavya.call('setConsent', { kind: 'ai_processing', granted: true }))
    must(await startDraft(kavya.call, [await showsPage(world, kavya.call)]))
    await world.settle()
    const hers = ['passkey', 'recovery_code', 'child', 'letter_draft', 'letter_draft_media']
    const kept = async () => {
      const all = await everything(world)
      return hers.filter((table) => (all[table] ?? []).length > 0)
    }
    expect(await kept()).toEqual(hers)

    must(await closeWithPasskey(kavya.call, (await proofBy(kavya, 'close_account')).passkey))
    await world.settle()
    // Her question stays with Meera's answer, so a row without a name does too.
    must(await meera.call('seeThread', { threadId: thread.id }))
    expect(await kept()).toEqual([])
  })

  it('takes a post with it, so nobody is left with one by nobody', async () => {
    const { arjun, meera, circle } = family
    const { id } = must(await createPost(arjun, { text: 'Bougainvillea again', circleIds: [circle.id] }))
    must(await closeAccount(arjun, { password: ARJUN.password }))
    expect((await seePost(meera.call, id)).ok).toBe(false)
    expect(await whatIsLeft(world)).not.toContain('Bougainvillea')
  })
})

it('asks the last core member to close the circle first when the others never joined', async () => {
  const world = await createWorld()
  const { arjun, circle } = await arjunStartsACircle(world)
  expect(circle.members.find(({ id }) => id === appaIn(circle))?.joined).toBe(false)
  // Open screens are rung after the answer, and that is noted too.
  await world.settle()
  const before = await everything(world)
  const refused = { ok: false, error: 'last_core_member' }
  expect(await closeAccount(arjun, { password: ARJUN.password })).toEqual(refused)
  expect(await everything(world)).toEqual(before)

  must(await closeCircle(arjun, circle, FAMILY.name))
  must(await closeAccount(arjun, { password: ARJUN.password }))
  expect((await atHome(arjun)).ok).toBe(false)
})

describe('while the sign-in service is down', () => {
  let world: World
  let family: Family
  let remove: (loginId: string) => Promise<void>

  beforeEach(async () => {
    world = await createWorld()
    family = await aFamily(world)
    remove = world.signIn.removeLogin.bind(world.signIn)
    world.signIn.removeLogin = (loginId) => Promise.reject(new Error(`No answer about ${loginId}, ${MEERA.email}`))
  })

  it('an account closes all the same, and nobody can sign in to it from that moment', async () => {
    const elsewhere = world.browser()
    must(await elsewhere('signIn', MEERA))
    must(await closeAccount(family.meera.call, { password: PASSWORD }))
    for (const call of [family.meera.call, elsewhere]) {
      expect(await atHome(call)).toEqual({ ok: false, error: 'sign_in_required' })
    }
    expect(await world.browser()('signIn', MEERA)).toEqual(WRONG)
    const left = await whatIsLeft(world)
    for (const gone of [MEERA.email, 'Meera', 'Only for me', 'The beach at last']) expect(left).not.toContain(gone)
    expect(await sees(family.arjun)).not.toContain('The beach at last')

    await world.settle()
    // Someone may read these, so they say what failed, and never for whom.
    const shown = world.problems.map(asPrinted).join('\n')
    expect(shown).not.toBe('')
    expectNothingPrivate(shown, [family.meera.id, 'Meera'])
  })

  it('signing up again with the same email does not open it either', async () => {
    must(await closeAccount(family.meera.call, { password: PASSWORD }))
    const before = (await everything(world)).person
    expect(await world.browser()('signUp', { ...ARJUN, ...MEERA })).toEqual(WRONG)
    expect((await everything(world)).person).toEqual(before)
  })

  it('the login is tried again for days, and then it is gone', async () => {
    must(await closeAccount(family.meera.call, { password: PASSWORD }))
    await world.settle()
    for (let day = 0; day < 8; day++) {
      await hoursPass(world.db, 24, ['event'])
      await world.tick()
    }
    let removed = 0
    world.signIn.removeLogin = (loginId) => {
      removed++
      return remove(loginId)
    }
    for (let day = 0; day < 2; day++) {
      await hoursPass(world.db, 24, ['event'])
      await world.tick()
    }
    expect(removed).toBe(1)
    // The email is free again, and starts with nothing.
    const again = world.browser()
    must(await again('signUp', { ...ARJUN, ...MEERA, name: 'Meera' }))
    expect(await sees(again)).toEqual([])
  })
})

it('changes nothing at all when the database fails half way, and leaves the login alone', async () => {
  const world = await createWorld()
  const { meera } = await aFamily(world)
  const before = await everything(world)
  let left = Infinity
  world.beforeQuery = (sql) => {
    if (/^\s*(delete|update|insert|with)\b/i.test(sql) && left-- <= 0) throw new Error('The database is gone')
  }
  for (const changes of [1, 3, 5]) {
    left = changes
    expect((await closeAccount(meera.call, { password: PASSWORD })).ok).toBe(false)
    left = Infinity
    await world.settle()
    expect(await everything(world)).toEqual(before)
  }
  must(await world.browser()('signIn', MEERA))
  must(await closeAccount(meera.call, { password: PASSWORD }))
})
