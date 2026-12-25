import { expect, it, vi } from 'vitest'
import { V1, WEB_ORIGIN } from '../support/api'
import { ARJUN } from '../support/people'
import { expectProblem } from '../support/problems'
import { REQUESTS } from '../support/requests'
import { deploysWorkers } from '../support/worker'

vi.setConfig({ testTimeout: 30_000 })

const deploy = deploysWorkers()
const JSON_TYPE = { origin: WEB_ORIGIN, 'content-type': 'application/json' }

it('at our own address: something new is where it says, and a 204 is nothing but that', async () => {
  const live = await deploy()
  const signUp = { method: 'POST', headers: JSON_TYPE, body: JSON.stringify(ARJUN) }
  const cookie = (await live.visit(`/api${V1}/accounts`, signUp)).headers.get('set-cookie')?.split(';')[0] ?? ''
  const address = `${WEB_ORIGIN}/api${V1}/circles`
  const body = JSON.stringify({ name: 'Raman family' })
  const made = await live.visit(address, { method: 'POST', headers: { ...JSON_TYPE, cookie }, body })
  expect(made.status).toBe(201)
  const { id } = (await made.json()) as { id: string }
  const { href } = new URL(made.headers.get('location') ?? '/nowhere', address)
  expect(href).toBe(`${address}/${id}`)
  const shown = await live.visit(href, { headers: { cookie } })
  expect([shown.status, await shown.json()]).toEqual([200, expect.objectContaining({ id })])

  const session = `/api${V1}/sessions/current`
  const left = await live.visit(session, { method: 'DELETE', headers: { origin: WEB_ORIGIN, cookie } })
  expect([left.status, await left.text(), left.headers.get('cache-control')]).toEqual([204, '', 'no-store'])
  expect(left.headers.get('x-content-type-options')).toBe('nosniff')
  expect(live.log()).toBe('')
})

it('nothing answers without its version, except what isn’t for screens', async () => {
  const live = await deploy()
  for (const { asks } of Object.values(REQUESTS)) {
    const [method = '', path = ''] = asks.split(' ')
    const address = `/api${path.replaceAll(/:\w+/g, crypto.randomUUID())}`
    const response = await live.visit(address, { method, headers: { origin: WEB_ORIGIN } })
    await expectProblem(response, 404, 'not_found')
  }
  // Those are set up at other companies, and on the machine we build on.
  expect((await live.visit('/api/health')).status).toBe(200)
  const callback = await live.visit('/api/callbacks/speech', { method: 'POST', body: '{}' })
  await expectProblem(callback, 401, 'sign_in_required')
  for (const path of ['/health', '/callbacks/speech']) {
    await expectProblem(await live.visit(`/api${V1}${path}`), 404, 'not_found')
  }
})
