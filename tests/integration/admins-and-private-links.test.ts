import type { Circle } from '@anvaya/shared'
import { beforeEach, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import type { Someone } from '../support/circles'
import { M4A } from '../support/made/voices'
import { appaIn, arjunStartsACircle, ask, must } from '../support/people'
import { openAgain, postOf, shutDown, takeOrder, twoAdmins } from '../support/safety'
import { writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** SPEC 27.10, for somebody without an account, who hears a question through a private link. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

let world: World
let admins: { first: Someone; second: Someone }
let circle: Circle
let arjun: Call
let holder: Call
let threadId: string
let url: string
beforeEach(async () => {
  world = await createWorld()
  ;({ arjun, circle } = await arjunStartsACircle(world))
  const { audioId, uploadUrl } = must(await arjun('startUpload', M4A))
  world.upload(uploadUrl)
  const question = { kind: 'audio', audioId } as const
  const asked = { circleId: circle.id, tellerId: appaIn(circle), question, withoutJoining: true }
  const { linkUrl, thread } = must(await ask(arjun, asked))
  threadId = thread.id
  await world.settle()
  holder = world.browser(linkUrl)
  url = must(await holder('seeQuestion', {})).originalUrl ?? ''
  expect(await plays(url)).toBe(true)
  admins = await twoAdmins(world)
})
const plays = async (link: string) => (await world.files.open(link)) !== null
const aCase = async () => must(await takeOrder(admins.first.call, postOf(await writes(arjun, 'Our news', [circle])))).id

const WAYS: Record<string, () => Promise<unknown>> = {
  'an order is about the question': async () => {
    const { turns } = must(await arjun('seeThread', { threadId }))
    return must(await takeOrder(admins.first.call, { kind: 'turn', id: turns[0]?.id ?? '' }))
  },
  'an admin closes the account of whoever asked': async () =>
    must(await shutDown(admins.first.call, await aCase(), 'account', 'now')),
  'an admin closes the circle': async () => must(await shutDown(admins.first.call, await aCase(), 'circle', 'now')),
}

it.each(Object.keys(WAYS))('stops playing when %s', async (name) => {
  await WAYS[name]?.()
  await world.settle()
  expect(await holder('seeQuestion', {})).toMatchObject({ ok: false })
  expect(await plays(url)).toBe(false)
  expect(world.problems).toEqual([])
})

it('plays anew once the account is open again, but not by the link from before', async () => {
  const caseId = await aCase()
  must(await shutDown(admins.first.call, caseId, 'account', 'now'))
  await world.settle()
  must(await openAgain(admins.second.call, caseId, 'account'))
  const again = must(await holder('seeQuestion', {})).originalUrl ?? ''
  expect(await plays(again)).toBe(true)
  expect(await plays(url)).toBe(false)
})
