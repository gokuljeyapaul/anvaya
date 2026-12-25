import { beforeEach, describe, expect, it } from 'vitest'
import { V1 } from '../support/api'
import {
  createChild,
  handedOver,
  KAVYA,
  previewFor,
  removeChild,
  tellsAStory,
  TITLE,
  withAChild,
} from '../support/children'
import { PASSWORD } from '../support/circles'
import { must } from '../support/people'
import { expectProblem } from '../support/problems'
import { answerTo, askedOf, everythingIn } from '../support/requests'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

let world: World
beforeEach(async () => {
  world = await createWorld()
})

describe('for the adult', () => {
  it('a new profile is 201, and says where it is, which only they can open', async () => {
    const { arjun, meera, circle } = await withAChild(world)
    const response = await answerTo(world, meera.call, 'createChild', { circleId: circle.id, ...KAVYA })
    const made = (await response.json()) as { id: string }
    const asked = `https://api.anvaya.test${V1}/circles/${circle.id}/children`
    const { pathname } = new URL(response.headers.get('location') ?? '/nowhere', asked)
    expect([response.status, pathname]).toEqual([201, `${V1}/children/${made.id}`])

    const shown = await answerTo(world, meera.call, 'seeChild', { childId: made.id })
    expect([shown.status, await shown.json()]).toEqual([200, made])
    // Arjun runs the circle as well, and still never learns that there is one.
    const looks = async (childId: string) => {
      const response = await answerTo(world, arjun.call, 'seeChild', { childId })
      await expectProblem(response, 404, 'not_found')
      return everythingIn(response)
    }
    expect(await looks(made.id)).toEqual(await looks(crypto.randomUUID()))
  })

  it('what has nothing to say is 204, and can be said again', async () => {
    const { meera, child, storyId } = await withAChild(world)
    const { mark } = must(await previewFor(meera.call, child.id, storyId))
    const one = { childId: child.id, turnId: storyId }
    for (const [name, input] of [
      ['putOnShelf', { ...one, title: TITLE, mark }],
      ['putOnShelf', { ...one, title: TITLE, mark }],
      ['takeOffShelf', one],
      ['takeOffShelf', one],
      ['openChildView', { childId: child.id }],
    ] as const) {
      const response = await answerTo(world, meera.call, name, input)
      expect([name, response.status, await response.text()]).toEqual([name, 204, ''])
    }
  })
})

describe('a phone in a child’s hand', () => {
  const JSON_TYPE = { 'content-type': 'application/json' }

  /** What is said before anybody looks at who is asking has to be the same for everyone. */
  async function hearsWhatAnyoneHears(status: number, code: string, ask: (cookie: object) => Promise<Response>) {
    const { phone } = await handedOver(world)
    const cookie = world.cookieOf(phone)
    const theirs = await ask({ cookie })
    await expectProblem(theirs.clone(), status as 405, code)
    expect(theirs.headers.has('set-cookie')).toBe(false)
    expect(await everythingIn(theirs)).toEqual(await everythingIn(await ask({})))
    // And it is still the child's.
    await expectProblem(await world.send('GET', '/home', { cookie }), 403, 'child_view_open')
  }

  it.each([
    ['DELETE', '/child-view', 'GET, HEAD'],
    ['GET', '/child-view/exit', 'POST'],
    ['PATCH', '/me', 'GET, HEAD, PUT'],
    ['POST', '/home', 'GET, HEAD'],
  ])('learns nothing from the wrong method: %s %s', async (method, path, allow) => {
    await hearsWhatAnyoneHears(405, 'method_not_allowed', async (cookie) => {
      const response = await world.send(method, path, { ...JSON_TYPE, ...cookie })
      expect(response.headers.get('allow')).toBe(allow)
      return response
    })
  })

  it.each(['leaveChildView', 'signIn', 'startCircle'])(
    'learns nothing from a body that isn’t JSON: %s',
    async (name) => {
      await hearsWhatAnyoneHears(415, 'json_needed', (cookie) =>
        world.send('POST', askedOf(name).path, { 'content-type': 'text/plain', ...cookie }, '{}'),
      )
    },
  )

  it('learns nothing from a body that is too big', async () => {
    await hearsWhatAnyoneHears(413, 'body_too_big', (cookie) =>
      world.send('POST', askedOf('leaveChildView').path, { ...JSON_TYPE, ...cookie }, ' '.repeat(64 * 1024 + 1)),
    )
  })

  it('is told no more than that it is a child’s, whatever is sent and whoever’s it is', async () => {
    const { phone, child, circle } = await handedOver(world)
    const cookie = world.cookieOf(phone)
    const asks = [
      world.send('GET', `/circles/${circle.id}`, { cookie }),
      world.send('GET', `/circles/${crypto.randomUUID()}`, { cookie }),
      world.send('GET', `/children/${child.id}`, { cookie }),
      world.send('POST', '/circles', { cookie, ...JSON_TYPE }, '{'),
      world.send('GET', '/question', { cookie, 'x-anvaya-link': 'x'.repeat(43) }),
    ]
    const [first, ...others] = await Promise.all((await Promise.all(asks)).map(everythingIn))
    expect(first).toMatchObject({ status: 403 })
    for (const other of others) expect(other).toEqual(first)
  })

  it('hears the same of a story that isn’t on the shelf as of one that isn’t there', async () => {
    const family = await handedOver(world)
    const { storyId } = await tellsAStory(world, family)
    const hears = async (turnId: string) => {
      const response = await answerTo(world, family.phone, 'seeChildStory', { turnId })
      await expectProblem(response, 404, 'not_found')
      return everythingIn(response)
    }
    expect(await hears(storyId)).toEqual(await hears(crypto.randomUUID()))
  })

  it('is signed out with a 401 when the profile goes', async () => {
    const { phone, child, circle } = await handedOver(world)
    const elsewhere = world.browser()
    must(await elsewhere('signIn', { email: 'meera@example.com', password: PASSWORD }))
    must(await removeChild(elsewhere, child.id))
    const answer = await world.send('GET', '/child-view', { cookie: world.cookieOf(phone) })
    await expectProblem(answer, 401, 'sign_in_required')
    expect(answer.headers.get('www-authenticate')).toBe('Session')
    must(await createChild(elsewhere, circle))
  })
})
