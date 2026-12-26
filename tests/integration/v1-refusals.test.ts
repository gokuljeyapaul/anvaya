import { ERROR_STATUS } from '@anvaya/shared'
import type { ErrorCode } from '@anvaya/shared'
import { describe, expect, it, vi } from 'vitest'
import { AppError } from '../../api/src/http/app-error'
import { asAnAdmin, asArjun, IDS, testApp, V1, WEB_ORIGIN } from '../support/api'
import { expectProblem, problem } from '../support/problems'
import { askedOf, everythingIn, isForAdmins, REQUESTS } from '../support/requests'

const JSON_TYPE = 'application/json'
const TOO_BIG = 64 * 1024 + 1
const RIGHT = { origin: WEB_ORIGIN, 'content-type': JSON_TYPE }
const allowed = { identify: () => Promise.resolve(asArjun), can: () => Promise.resolve(true) }
const all = Object.keys(REQUESTS).map((name) => ({ name, ...askedOf(name) }))
/** Whoever may do it, so that nothing but what they sent can be wrong. */
const whoMay = (name: string) => (isForAdmins(name) ? asAnAdmin() : allowed)
const withIds = (path: string) => path.replaceAll(/:\w+/g, IDS.circle)
const changes = all.filter(({ method }) => method !== 'GET')
const withBodies = all.filter(({ method }) => ['POST', 'PUT', 'PATCH'].includes(method))

/** A body that notes when somebody begins to read it, and never says how long it is. */
function slowBody(size = 10) {
  const read = vi.fn()
  let left = size
  const body = new ReadableStream<Uint8Array>(
    {
      pull: (controller) => {
        read()
        const part = Math.min(left, 16 * 1024)
        if (part > 0) controller.enqueue(new Uint8Array(part).fill(32))
        left -= part
        if (left === 0) controller.close()
      },
    },
    { highWaterMark: 0 },
  )
  return { body, read }
}
const requestWith = (method: string, path: string, headers: Record<string, string>, body?: ReadableStream | string) =>
  new Request(`https://api.anvaya.test${V1}${withIds(path)}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body, duplex: 'half' }),
  })

describe('a refusal', () => {
  it.each(Object.entries(ERROR_STATUS))('is written the usual way: %s, %d', async (code, status) => {
    const seeCircle = () => Promise.reject(new AppError(code as ErrorCode))
    const response = await testApp({ seeCircle }, allowed).send('GET', `/circles/${IDS.circle}`)
    await expectProblem(response, status, code)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.has('location')).toBe(false)
  })

  it('says whose city is needed, as before', async () => {
    const seeCircle = () => Promise.reject(new AppError('city_needed', [IDS.appa]))
    const response = await testApp({ seeCircle }, allowed).send('GET', `/circles/${IDS.circle}`)
    await expectProblem(response, 409, 'city_needed', { people: [IDS.appa] })
  })

  it('that asks for signing in never opens the browser’s own window for a password', async () => {
    for (const code of ['sign_in_required', 'wrong_credentials'] as const) {
      const seeCircle = () => Promise.reject(new AppError(code))
      const response = await testApp({ seeCircle }, allowed).send('GET', `/circles/${IDS.circle}`)
      expect(response.headers.get('www-authenticate')).toBe('Session')
    }
  })

  it('for too many tries doesn’t say when the first one was', async () => {
    const seeCircle = () => Promise.reject(new AppError('too_many_tries'))
    const response = await testApp({ seeCircle }, allowed).send('GET', `/circles/${IDS.circle}`)
    await expectProblem(response, 429, 'too_many_tries')
    expect(response.headers.has('retry-after')).toBe(false)
  })
})

it('HEAD says what GET would, without the body, and needs no Origin', async () => {
  const circle = { id: IDS.circle, name: 'Raman family', members: [], withoutChildren: false }
  const { app } = testApp({ seeCircle: () => Promise.resolve(circle) }, allowed)
  const response = await app.request(requestWith('HEAD', '/circles/:circleId', {}))
  expect([response.status, await response.text()]).toEqual([200, ''])
})

describe('the wrong method at a right address', () => {
  const addresses = [...new Set(all.map(({ path }) => path))]
  const methodsAt = (path: string) => all.filter((one) => one.path === path).map(({ method }) => method)

  it.each(addresses)('says which are right: %s', async (path) => {
    const can = vi.fn(() => Promise.resolve(true))
    const { send } = testApp({}, { ...(path.startsWith('/admin/') ? asAnAdmin() : allowed), can })
    const right = methodsAt(path)
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].filter((one) => !right.includes(one))) {
      const response = await send(method, withIds(path))
      await expectProblem(response, 405, 'method_not_allowed')
      const allow = (response.headers.get('allow') ?? '').split(/\s*,\s*/)
      expect(allow.filter((one) => !['HEAD', 'OPTIONS'].includes(one)).toSorted()).toEqual(right.toSorted())
    }
    // Asking about somebody's circle here could give away that there is one.
    expect(can).not.toHaveBeenCalled()
  })

  it('is no address at all where only admins go', async () => {
    const { app } = testApp({}, allowed)
    for (const path of addresses.filter((one) => one.startsWith('/admin/'))) {
      for (const method of ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
        const hears = async (at: string) => everythingIn(await app.request(requestWith(method, at, RIGHT)))
        expect(await hears(path), `${method} ${path}`).toEqual(await hears('/nowhere'))
      }
    }
  })

  it('is told apart from no address at all', async () => {
    const { send } = testApp({}, allowed)
    for (const method of ['GET', 'POST', 'PATCH']) {
      await expectProblem(await send(method, '/nowhere'), 404, 'not_found')
    }
  })
})

describe('a body', () => {
  it('that isn’t said to be JSON is refused, whatever is in it', async () => {
    const { app } = testApp({}, allowed)
    const body = JSON.stringify({ name: 'Raman family' })
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'text/json', 'application/jsonp']) {
      const response = await app.request(requestWith('POST', '/circles', { ...RIGHT, 'content-type': type }, body))
      await expectProblem(response, 415, 'json_needed')
    }
    const untold = slowBody()
    await expectProblem(
      await app.request(requestWith('POST', '/circles', { origin: WEB_ORIGIN }, untold.body)),
      415,
      'json_needed',
    )
  })

  it('may say how its letters are written', async () => {
    const startCircle = vi.fn(() => Promise.reject(new AppError('not_ready')))
    const { app } = testApp({ startCircle }, allowed)
    for (const type of ['application/json; charset=utf-8', 'Application/JSON']) {
      const headers = { ...RIGHT, 'content-type': type }
      await app.request(requestWith('POST', '/circles', headers, JSON.stringify({ name: 'Raman family' })))
    }
    expect(startCircle).toHaveBeenCalledTimes(2)
  })

  it('that is too big is refused, whether or not it says so, and read no further than it must be', async () => {
    const { app } = testApp({}, allowed)
    const said = requestWith('POST', '/circles', { ...RIGHT, 'content-length': String(TOO_BIG) }, ' '.repeat(TOO_BIG))
    await expectProblem(await app.request(said), 413, 'body_too_big')
    const endless = slowBody(100 * TOO_BIG)
    await expectProblem(await app.request(requestWith('POST', '/circles', RIGHT, endless.body)), 413, 'body_too_big')
    expect(endless.read.mock.calls.length).toBeLessThan(20)
  })

  it('isn’t needed, nor what kind it is, when there is nothing to say', async () => {
    const handler = vi.fn(() => Promise.resolve({ done: true as const }))
    const { app } = testApp({ signOut: handler, deleteTurn: handler }, allowed)
    for (const [method, path] of [
      ['DELETE', '/sessions/current'],
      ['DELETE', `/turns/${IDS.turn}`],
    ] as const) {
      expect((await app.request(requestWith(method, path, { origin: WEB_ORIGIN }))).status).toBe(204)
    }
    expect(handler).toHaveBeenCalledTimes(2)
  })
})

describe('a change from another website', () => {
  const SMALL = JSON.stringify({ name: 'Raman family' })

  it.each(changes)('is refused, whatever it says and whoever is signed in: $name', async ({ name, method, path }) => {
    const services = whoMay(name)
    const identify = vi.fn(services.identify)
    const handler = vi.fn(() => Promise.resolve({ done: true }))
    const { app } = testApp({ [name]: handler }, { ...services, identify })
    const elsewhere: Record<string, string>[] = [{}, { origin: 'https://elsewhere.test' }, { origin: 'null' }]
    for (const from of elsewhere) {
      for (const [type, body] of [
        [JSON_TYPE, SMALL],
        [JSON_TYPE, '{'],
        ['text/plain', SMALL],
      ] as const) {
        const response = await app.request(requestWith(method, path, { 'content-type': type, ...from }, body))
        await expectProblem(response, 403, 'wrong_origin')
      }
      // Its length is said, so nothing of it has to be read.
      const { body, read } = slowBody(SMALL.length)
      const headers = { 'content-type': JSON_TYPE, 'content-length': String(SMALL.length), ...from }
      await expectProblem(await app.request(requestWith(method, path, headers, body)), 403, 'wrong_origin')
      expect(read).not.toHaveBeenCalled()
    }
    expect(identify).not.toHaveBeenCalled()
    expect(handler).not.toHaveBeenCalled()
  })
})

describe('someone who may not', () => {
  const forAdmins = withBodies.filter(({ name }) => isForAdmins(name))
  /** Whose they are is only looked at once what was sent is in the right shape, so that tells nobody anything. */
  const OWN_CHECK = ['becomeParent', 'block', 'removePasskey', 'tellHelper']
  const things = withBodies.filter(
    ({ name, path }) => path.includes('Id') && !isForAdmins(name) && !OWN_CHECK.includes(name),
  )

  /** Else what they send could tell them whether something is there. */
  it.each(things)(
    'hears the same whatever they send, and nobody looks when it is refused anyway: $name',
    async (one) => {
      const can = vi.fn(() => Promise.resolve(false))
      const { app } = testApp({}, { ...allowed, can })
      const hears = async (type: string, body: string) => {
        const headers = { origin: WEB_ORIGIN, 'content-type': type }
        return app.request(requestWith(one.method, one.path, headers, body))
      }
      await expectProblem(await hears('text/plain', 'hello'), 415, 'json_needed')
      await expectProblem(await hears(JSON_TYPE, ' '.repeat(TOO_BIG)), 413, 'body_too_big')
      expect(can).not.toHaveBeenCalled()

      const wrong = await everythingIn(await hears(JSON_TYPE, '{}'))
      expect(await everythingIn(await hears(JSON_TYPE, '{'))).toEqual(wrong)
      expect(wrong).toMatchObject({ status: 404, body: JSON.stringify(problem(404, 'not_found')) })
    },
  )

  it.each(forAdmins)(
    'hears of an address of the admins what they hear of none: $name',
    async ({ name, method, path }) => {
      const handler = vi.fn(() => Promise.resolve({ done: true }))
      const { app } = testApp({ [name]: handler }, allowed)
      const bodies = [
        ['text/plain', 'hello'],
        [JSON_TYPE, ' '.repeat(TOO_BIG)],
        [JSON_TYPE, '{}'],
        [JSON_TYPE, '{'],
      ] as const
      for (const origin of [WEB_ORIGIN, 'https://elsewhere.test']) {
        for (const [type, body] of bodies) {
          const headers = { origin, 'content-type': type }
          const hears = async (at: string) => everythingIn(await app.request(requestWith(method, at, headers, body)))
          expect(await hears(path)).toEqual(await hears('/nowhere'))
        }
      }
      expect(handler).not.toHaveBeenCalled()
    },
  )

  it.each(forAdmins)('is told what is wrong with it when they are an admin: $name', async ({ name, method, path }) => {
    const handler = vi.fn(() => Promise.resolve({ done: true }))
    const { app } = testApp({ [name]: handler }, asAnAdmin())
    const hears = (type: string, body: string) =>
      app.request(requestWith(method, path, { origin: WEB_ORIGIN, 'content-type': type }, body))
    await expectProblem(await hears('text/plain', 'hello'), 415, 'json_needed')
    await expectProblem(await hears(JSON_TYPE, ' '.repeat(TOO_BIG)), 413, 'body_too_big')
    await expectProblem(await hears(JSON_TYPE, '{'), 400, 'invalid_request')
    expect(handler).not.toHaveBeenCalled()
  })
})
