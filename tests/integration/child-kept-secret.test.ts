import { contract } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { beforeEach, expect, it, vi } from 'vitest'
import { approves, handedOver, KAVYA, openView, previewFor, putOnShelf, removeChild } from '../support/children'
import { seeShelf, seeStory, seeStories, withAChild } from '../support/children'
import { PASSWORD } from '../support/circles'
import { allThatIsShownTo } from '../support/confirming'
import { everything } from '../support/housekeeping'
import { must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

let world: World
beforeEach(async () => {
  world = await createWorld()
})

it('somebody else in the circle sees the same with a child in it as without', async () => {
  const { arjun, circle, child } = await handedOver(world)
  const withOne = await allThatIsShownTo(arjun.call, circle)
  const herOther = world.browser()
  must(await herOther('signIn', { email: 'meera@example.com', password: PASSWORD }))
  must(await removeChild(herOther, child.id))
  expect(await allThatIsShownTo(arjun.call, circle)).toBe(withOne)
})

it('a child’s id gets everybody else the same answer as an id that is nobody’s', async () => {
  const { arjun, child, storyId } = await handedOver(world)
  const cookie = world.cookieOf(arjun.call)
  const said = { ...KAVYA, title: 'Mine', mark: 'x', proof: { password: PASSWORD }, to: 'everyone', turnId: storyId }
  // These say whose it is in the body, and are guarded all the same.
  const inBody = ['createChild', 'openChildView', 'sendLetter']
  const told: string[] = []
  for (const [name, { method, path }] of Object.entries<Endpoint>(contract)) {
    if (!path.includes(':') && !inBody.includes(name)) continue
    const answerFor = async (id: string) => {
      const address = path.replaceAll(/:\w+/g, (param) =>
        param === ':turnId' && path.includes('child') ? storyId : id,
      )
      const body = JSON.stringify({ ...said, ...(inBody.includes(name) && { childId: id, circleId: id }) })
      const answer = await world.send(method, address, { cookie }, method === 'GET' ? '' : body)
      return [answer.status, await answer.text()].join(' ')
    }
    if ((await answerFor(child.id)) !== (await answerFor(crypto.randomUUID()))) told.push(name)
  }
  expect(told).toEqual([])
  expect(world.problems).toEqual([])
})

it('nothing that waits for work, an email or a report says who or how old the child is', async () => {
  const { child } = await handedOver(world)
  await world.tick()
  const { child: profile = [], child_shelf: shelf = [], child_view: view = [], ...others } = await everything(world)
  const { guardian = [], child_circle: allowed = [], ...rest } = others
  expect([profile.length, shelf.length, view.length, guardian.length]).toEqual([1, 1, 1, 1])
  // Whose they are and where they may be, by their ids alone.
  expect(JSON.stringify([guardian, allowed])).not.toContain(child.name)
  const elsewhere = JSON.stringify([rest, world.email.sent, world.problems.map(String)])
  for (const word of [child.id, child.name]) expect(elsewhere).not.toContain(word)
  expect(elsewhere).not.toMatch(/\b4-6\b/)
})

it('scenes shared after the adult looked keep the story off the shelf', async () => {
  const family = await withAChild(world)
  const { meera, child, storyId } = family
  const { mark } = must(await previewFor(meera.call, child.id, storyId))
  await approves(family, [0])
  expect(await putOnShelf(meera.call, child.id, storyId, mark)).toEqual({ ok: false, error: 'look_again' })
  expect(must(await seeShelf(meera.call, child.id)).items).toEqual([])
})

it('scenes shared at the very moment it is put there never reach the child unseen', async () => {
  const family = await withAChild(world)
  const { meera, child, storyId } = family
  const { mark } = must(await previewFor(meera.call, child.id, storyId))
  let isShared = false
  world.beforeQuery = async (sql) => {
    if (isShared || !sql.includes('insert into child_shelf')) return
    isShared = true
    await approves(family, [0])
  }
  await putOnShelf(meera.call, child.id, storyId, mark)
  expect(isShared).toBe(true)
  must(await openView(meera.call, child.id))
  expect(must(await seeStories(meera.call)).items).toEqual([])
  expect((await seeStory(meera.call, storyId)).ok).toBe(false)
})
