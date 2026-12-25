import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ARJUN, must, QUESTION, ask, APPA_LOGIN } from '../support/people'
import { coreOf, invitationFor, invite, newPerson, PASSWORD, seeProfile, setRole, startAlone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { aFamily, whatTheySee } from '../support/family'
import type { Family } from '../support/family'
import { everything } from '../support/housekeeping'
import { seeCircleTimeline, seePost, sees, writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const HIDDEN = { ok: false, error: 'not_found' }
const WRONG = { ok: false, error: 'wrong_credentials' }
const MEERA = { email: 'meera@example.com', password: PASSWORD }

describe('closing an account', () => {
  let world: World
  let family: Family

  beforeEach(async () => {
    world = await createWorld()
    family = await aFamily(world)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })
  const filesOf = (personId: string) => [...world.files.stored].filter((path) => path.startsWith(personId))

  it('takes their own things away from everywhere, and nobody can sign in as them', async () => {
    const { meera, arjun, circle, postId } = family
    const elsewhere = world.browser()
    must(await elsewhere('signIn', MEERA))
    must(await closeAccount(meera.call, { password: PASSWORD }))
    await world.settle()

    for (const call of [meera.call, elsewhere]) {
      expect(await call('home', {})).toEqual({ ok: false, error: 'sign_in_required' })
    }
    expect(await world.browser()('signIn', MEERA)).toEqual(WRONG)
    expect(await seePost(arjun, postId)).toEqual(HIDDEN)
    expect(await sees(arjun)).not.toContain('The beach at last')
    expect(filesOf(meera.id)).toEqual([])
    const { members } = must(await arjun('seeCircle', { circleId: circle.id }))
    expect(members.map(({ name }) => name)).toEqual(expect.not.arrayContaining(['Meera']))
    const left = JSON.stringify(await everything(world))
    for (const gone of [MEERA.email, 'The beach at last', 'Only for me']) expect(left).not.toContain(gone)

    // The same email can start over, with nothing from before.
    const again = await newPerson(world, 'Meera')
    expect(must(await again.call('home', {})).circles).toEqual([])
    expect(await sees(again.call)).toEqual([])
  })

  it('takes their stories, replies and voices, and leaves the questions others asked with those people', async () => {
    const { arjun, appa, circle, threadId, storyId } = family
    must(await closeAccount(appa, { password: APPA_LOGIN.password }))
    await world.settle()

    const { turns } = must(await arjun('seeThread', { threadId: threadId }))
    expect(turns.map(({ kind }) => kind)).toEqual(['question'])
    expect(await arjun('play', { turnId: storyId })).toEqual(HIDDEN)
    expect(must(await seeCircleTimeline(arjun, circle)).items.map(({ kind }) => kind)).toEqual(['post', 'question'])
    // Only Meera's two pictures are left.
    expect(world.files.stored.size).toBe(2)
    const left = JSON.stringify(await everything(world))
    for (const gone of [APPA_LOGIN.email, 'And then she laughed.', 'voice_cloning', 'ai_processing']) {
      expect(left).not.toContain(gone)
    }
  })

  it("leaves other people's stories with them, even those told to the one who goes", async () => {
    const { arjun, appa, meera, circle, storyId } = family
    must(await setRole(arjun, circle, meera.id, 'core'))
    must(await setRole(arjun, family.cousins, meera.id, 'core'))
    must(await closeAccount(arjun, { password: ARJUN.password }))
    await world.settle()

    expect(await coreOf(meera.call, circle)).toEqual(['Meera'])
    const { url } = must(await appa('play', { turnId: storyId }))
    expect(await world.files.open(url)).not.toBeNull()
    expect(await sees(appa)).toContain('story')
    expect(await sees(meera.call)).toContain('story')
    must(await appa('deleteTurn', { turnId: storyId }))
  })

  it('ends what they had started: an invitation they sent, and a question waiting for them', async () => {
    const { arjun, meera, circle } = family
    must(await setRole(arjun, circle, meera.id, 'core'))
    must(await invite(meera.call, circle, 'Diya'))
    const token = await invitationFor(world, 'Diya')
    must(await ask(arjun, { circleId: circle.id, tellerId: meera.id, question: QUESTION, withoutJoining: false }))
    must(await closeAccount(meera.call, { password: PASSWORD }))
    expect((await world.browser()('seeInvitation', { token })).ok).toBe(false)
    must(await arjun('home', {}))
    expect((await sees(arjun)).filter((what) => what === 'question')).toHaveLength(2)
  })

  it('needs the right proof, and changes nothing without it', async () => {
    const before = await everything(world)
    const wrong: Parameters<typeof closeAccount>[1][] = [
      { password: 'not-her-password' },
      { password: ARJUN.password },
      // She has a password, so knowing her email is not enough.
      { email: MEERA.email },
      { email: ARJUN.email },
      {} as { email: string },
    ]
    for (const proof of wrong) expect((await closeAccount(family.meera.call, proof)).ok).toBe(false)
    expect(await closeAccount(family.meera.call, { password: 'not-her-password' })).toEqual(WRONG)
    expect((await closeAccount(world.browser(), { password: PASSWORD })).ok).toBe(false)
    expect(await everything(world)).toEqual(before)
    must(await world.browser()('signIn', MEERA))
  })

  it('asks someone who signs in with Google for their email instead', async () => {
    const kavya = world.browser()
    must(await kavya('finishGoogle', { code: 'kavya@example.com', state: 'state-1' }))
    await writes(kavya, 'Only mine')
    for (const proof of [{ email: 'meera@example.com' }, { password: PASSWORD }, { password: 'kavya@example.com' }]) {
      expect((await closeAccount(kavya, proof)).ok).toBe(false)
    }
    must(await closeAccount(kavya, { email: 'Kavya@Example.com' }))
    expect(JSON.stringify(await everything(world))).not.toContain('Only mine')
  })

  it('waits until the last core member has handed over, and until then changes nothing at all', async () => {
    const { arjun, meera, circle, cousins } = family
    const alone = must(await startAlone(arjun, 'Only Arjun'))
    must(await setRole(arjun, circle, meera.id, 'core'))
    const before = await everything(world)
    const sofar = await whatTheySee(world, family)
    // The family has Meera now, but the cousins would have nobody.
    const refused = { ok: false, error: 'last_core_member' }
    expect(await closeAccount(arjun, { password: ARJUN.password })).toEqual(refused)
    expect(await everything(world)).toEqual(before)
    expect(await whatTheySee(world, family)).toEqual(sofar)
    must(await arjun('seeCircle', { circleId: alone.id }))

    must(await setRole(arjun, cousins, meera.id, 'core'))
    must(await closeAccount(arjun, { password: ARJUN.password }))
    expect(JSON.stringify(await everything(world))).not.toContain(alone.id)
  })

  it('closes a circle with nobody else in it, though others were there once', async () => {
    const suresh = await newPerson(world, 'Suresh')
    const circle = must(await startAlone(suresh.call, 'Neighbours'))
    await world.db.query(
      `insert into circle_member (circle_id, person_id, role, removed_at) values ($1, $2, 'member', now())`,
      [circle.id, family.meera.id],
    )
    must(await closeAccount(suresh.call, { password: PASSWORD }))
    expect(JSON.stringify(await everything(world))).not.toContain(circle.id)
    expect(must(await seeProfile(family.meera.call)).name).toBe('Meera')
  })

  it('happens once, even when two ask together', async () => {
    const { call } = family.meera
    const both = await Promise.all([
      closeAccount(call, { password: PASSWORD }),
      closeAccount(call, { password: PASSWORD }),
    ])
    expect(both.some(({ ok }) => ok)).toBe(true)
    expect((await call('home', {})).ok).toBe(false)
    must(await family.arjun('home', {}))
  })

  it('is done at once when storage is busy, and the files follow', async () => {
    world.files.stuck = true
    must(await closeAccount(family.meera.call, { password: PASSWORD }))
    await world.settle()
    world.problems.length = 0
    world.files.stuck = false
    await world.tick()
    expect(filesOf(family.meera.id)).toEqual([])
  })
})
