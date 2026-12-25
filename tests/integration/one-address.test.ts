import { expect, it, vi } from 'vitest'
import { WEB_ORIGIN } from '../support/api'
import { ARJUN } from '../support/people'
import { deploysWorkers } from '../support/worker'

vi.setConfig({ testTimeout: 30_000 })

const deploy = deploysWorkers()
const OTHER = 'https://family.test'
const TOKEN = 'a-private-token-nobody-may-see-1234567890'

it('the short address only points here, and carries nothing along', async () => {
  const live = await deploy()
  for (const path of [
    '/anvaya',
    '/anvaya/',
    `/anvaya/join?token=${TOKEN}`,
    `/anvaya/${TOKEN}`,
    `/anvaya?next=//evil.test/${TOKEN}`,
    '/anvaya//evil.test',
    '/anvaya/api/home',
  ]) {
    const answer = await live.visit(`${OTHER}${path}`, { redirect: 'manual' })
    // Not for ever, so the app can still move.
    expect([path, answer.status]).toEqual([path, 302])
    const to = answer.headers.get('location') ?? ''
    // Browsers carry whatever follows "#" along to the new address, unless that has a "#" of its own.
    expect([path, to]).toEqual([path, `${WEB_ORIGIN}/#`])
    expect(answer.headers.get('set-cookie')).toBeNull()
    expect(await answer.text()).not.toContain(TOKEN)
  }
  expect(live.pages).toEqual([])
  expect(live.pooler.most()).toBe(0)
})

it('nothing is served at any other address, even for somebody who says they come from ours', async () => {
  const live = await deploy()
  const init = {
    method: 'POST',
    headers: { origin: WEB_ORIGIN, 'content-type': 'application/json', 'x-forwarded-host': new URL(WEB_ORIGIN).host },
    body: JSON.stringify(ARJUN),
    redirect: 'manual',
  } as const
  for (const path of ['/api/v1/accounts', '/anvaya/api/v1/accounts', '/v1/accounts']) {
    const answer = await live.visit(OTHER + path, init)
    expect([302, 404], path).toContain(answer.status)
    expect(answer.headers.get('set-cookie')).toBeNull()
  }
  // Not ours either, though it begins the same.
  for (const path of ['/', '/anvayasomething', '/api/health']) {
    expect((await live.visit(OTHER + path)).status, path).toBe(404)
  }
  expect([live.pages, live.supabase.asked, live.pooler.most()]).toEqual([[], [], 0])
})
