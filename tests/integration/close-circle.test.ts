import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { invitationFor, invite, newPerson, setRole, startAlone } from '../support/circles'
import { closeCircle } from '../support/closing'
import { aFamily, whatTheySee } from '../support/family'
import type { Family } from '../support/family'
import { everything } from '../support/housekeeping'
import { opens } from '../support/media'
import { addPhone, proofBy, WRONG } from '../support/passkeys'
import { appaIn, ARJUN, arjunAsksAppa, appaTellsAStory, ask, must, QUESTION } from '../support/people'
import { seePost, sees, seesIn } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { seesInvitation } from '../support/invitations'
import { atHome } from '../support/home'

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }

describe('closing a circle', () => {
  let world: World
  let family: Family
  const NAME = 'Raman family'

  beforeEach(async () => {
    world = await createWorld()
    family = await aFamily(world)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('removes everything in it, and the files behind that', async () => {
    const { arjun, circle, meera, threadId, storyId } = family
    must(await invite(arjun, circle, 'Diya'))
    const token = await invitationFor(world, 'Diya')
    const { linkUrl } = await openQuestion()
    must(await closeCircle(arjun, circle, NAME))
    await world.settle()

    const left = JSON.stringify(await everything(world))
    for (const gone of [circle.id, threadId, storyId, NAME, 'And then she laughed.', 'diya@example.com']) {
      expect(left).not.toContain(gone)
    }
    // Meera's face, and the picture in her post.
    expect(world.files.stored.size).toBe(2)
    for (const call of [arjun, family.appa, meera.call]) {
      expect(await call('seeCircle', { circleId: circle.id })).toEqual(HIDDEN)
    }
    expect((await seesInvitation(world.browser(), token)).ok).toBe(false)
    expect((await world.browser(linkUrl)('seeQuestion', {})).ok).toBe(false)
  })

  /** Someone who never joined, with a link still open. */
  async function openQuestion() {
    const { rows } = await world.db.query<{ id: string }>(
      `insert into person (name, language) values ('Lakshmi', 'ta-IN') returning id`,
    )
    await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      family.circle.id,
      rows[0]?.id,
    ])
    const { members } = must(await family.arjun('seeCircle', { circleId: family.circle.id }))
    const lakshmi = members.find(({ name }) => name === 'Lakshmi')
    const tellerId = lakshmi?.id ?? appaIn(family.circle)
    return must(
      await ask(family.arjun, { circleId: family.circle.id, tellerId, question: QUESTION, withoutJoining: true }),
    )
  }

  it('leaves every post with its author, and in their other circles', async () => {
    const { arjun, meera, circle, cousins, postId, pictureId } = family
    must(await closeCircle(arjun, circle, NAME))
    await world.settle()
    expect(must(await seePost(meera.call, postId)).circles).toEqual([cousins.id])
    expect(await sees(meera.call)).toEqual(['Only for me', 'The beach at last'])
    expect(await seesIn(arjun, cousins)).toEqual(['The beach at last'])
    expect(await opens(world, arjun, pictureId)).not.toBeNull()

    must(await closeCircle(arjun, cousins, 'Cousins'))
    expect(must(await seePost(meera.call, postId)).circles).toEqual([])
    expect(await seePost(arjun, postId)).toEqual(HIDDEN)
    expect(await opens(world, meera.call, pictureId)).not.toBeNull()
  })

  it('needs its exact name, and changes nothing without it', async () => {
    const before = await everything(world)
    for (const name of ['', 'Raman', 'raman family', `${NAME} `, 'Cousins']) {
      expect(await closeCircle(family.arjun, family.circle, name), name).toEqual(INVALID)
    }
    expect(await closeCircle(family.arjun, family.circle, undefined as never)).toEqual(INVALID)
    expect(await everything(world)).toEqual(before)
  })

  it('needs a fresh proof as well, because a stolen session must not end a family’s circle', async () => {
    const { arjun, circle } = family
    const { phone } = await addPhone(arjun, 'Phone', { password: ARJUN.password })
    const before = await everything(world)
    expect(await closeCircle(arjun, circle, NAME, null as never)).toEqual(INVALID)
    for (const proof of [{ password: 'not-this-one' }, await proofBy({ call: arjun, phone }, 'close_account')]) {
      expect(await closeCircle(arjun, circle, NAME, proof)).toEqual(WRONG)
    }
    expect((await everything(world)).circle).toEqual(before.circle)
    must(await closeCircle(arjun, circle, NAME, await proofBy({ call: arjun, phone }, 'close_circle')))
  })

  it('can’t be guessed at for long, even with the right password in the end', async () => {
    const { arjun, circle } = family
    for (let n = 0; n < 20; n += 1) await closeCircle(arjun, circle, NAME, { password: `wrong-guess-${String(n)}` })
    expect(await closeCircle(arjun, circle, NAME)).toEqual({ ok: false, error: 'too_many_tries' })
  })

  it('is for its core members only', async () => {
    // Running another circle doesn't help, not even one with the same name.
    must(await setRole(family.arjun, family.cousins, family.meera.id, 'core'))
    const before = await whatTheySee(world, family)
    const suresh = await newPerson(world, 'Suresh')
    must(await startAlone(suresh.call, NAME))
    for (const call of [family.meera.call, family.appa, suresh.call]) {
      expect(await closeCircle(call, family.circle, NAME)).toEqual(HIDDEN)
    }
    expect((await closeCircle(world.browser(), family.circle, NAME)).ok).toBe(false)
    expect(await whatTheySee(world, family)).toEqual(before)
  })

  it('happens once, even when two ask together', async () => {
    const { arjun, circle } = family
    const both = await Promise.all([closeCircle(arjun, circle, NAME), closeCircle(arjun, circle, NAME)])
    expect(both.map(({ ok }) => ok).toSorted()).toEqual([false, true])
    expect(both).toContainEqual(HIDDEN)
    expect(await closeCircle(arjun, circle, NAME)).toEqual(HIDDEN)
  })

  it('leaves nothing behind while AI is still at work on a story', async () => {
    world = await createWorld()
    const { arjun, circle } = await appaTellsAStory(world)
    must(await closeCircle(arjun, circle, NAME))
    await world.settle()
    await world.tick()
    expect(world.files.stored.size).toBe(0)
    const left = await everything(world)
    for (const table of ['circle', 'thread', 'turn', 'job', 'derived', 'link', 'media']) {
      expect(left[table], table).toEqual([])
    }
  })

  it('forgets someone who never joined and was nowhere else', async () => {
    world = await createWorld()
    const { arjun, circle } = await arjunAsksAppa(world)
    must(await closeCircle(arjun, circle, NAME))
    expect(must(await atHome(arjun)).circles).toEqual([])
    expect(JSON.stringify(await everything(world))).not.toMatch(/Raman|Appa/)
  })

  it('is done at once, even when storage is busy, and its files follow', async () => {
    world.files.stuck = true
    must(await closeCircle(family.arjun, family.circle, NAME))
    await world.settle()
    expect(await family.arjun('seeCircle', { circleId: family.circle.id })).toEqual(HIDDEN)
    world.problems.length = 0
    world.files.stuck = false
    await world.tick()
    expect(world.files.stored.size).toBe(2)
  })
})
