import { contract } from '@anvaya/shared'
import { expect, it, vi } from 'vitest'
import { handedOver, NOT_FOUND, removeChild, seeStory, seeStories, VIEW_OPEN } from '../support/children'
import { seeCircles } from '../support/home'
import { PASSWORD } from '../support/circles'
import { daysPass } from '../support/housekeeping'
import { ask, must, QUESTION } from '../support/people'
import { SIGNED_OUT } from '../support/passkeys'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

it('a clean-up that keeps little never gives the phone back to the adult’s session', async () => {
  const world = await createWorld({ keep: { endedLinks: 1, records: 1 } })
  const { phone } = await handedOver(world)
  await daysPass(world, 60)
  await world.cleanUp()
  expect(await seeCircles(phone)).toEqual(VIEW_OPEN)
})

it('once the profile has gone, the phone is like any that is signed out', async () => {
  const world = await createWorld()
  const { arjun, child, phone } = await handedOver(world)
  const herOther = world.browser()
  must(await herOther('signIn', { email: 'meera@example.com', password: PASSWORD }))
  must(await removeChild(herOther, child.id))
  expect(await seeCircles(phone)).toEqual(SIGNED_OUT)
  const teller = { name: 'Lakshmi', callName: 'Paati', language: 'ta-IN' } as const
  const circle = must(await arjun.call('startCircle', { name: 'Another family', teller }))
  const tellerId = circle.members.find(({ joined }) => !joined)?.id ?? arjun.id
  const asked = { circleId: circle.id, tellerId, question: QUESTION, withoutJoining: true }
  const { linkUrl } = must(await ask(arjun.call, asked))
  const headers = { cookie: world.cookieOf(phone), 'x-anvaya-link': new URL(linkUrl).hash.slice(1) }
  expect((await world.send('GET', contract.seeQuestion.path, headers)).status).toBe(200)
  must(await phone('signIn', { email: 'meera@example.com', password: PASSWORD }))
  must(await seeCircles(phone))
  expect(world.problems).toEqual([])
})

it('a story closes when whoever told it goes by another name', async () => {
  const world = await createWorld()
  const { phone, storyId } = await handedOver(world)
  must(await seeStory(phone, storyId))
  await world.db.query(`update person set name = 'Somebody else' where login_id is null`)
  expect(must(await seeStories(phone)).items).toEqual([])
  expect(await seeStory(phone, storyId)).toEqual(NOT_FOUND)
})
