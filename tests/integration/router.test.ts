import { contract } from '@anvaya/shared'
import type { Circle, Endpoint } from '@anvaya/shared'
import { describe, expect, it, vi } from 'vitest'
import { AppError } from '../../api/src/http/app-error'
import { asAppaWithLink, asArjun, IDS, testApp } from '../support/api'

const circle: Circle = { id: IDS.circle, name: 'Raman family', members: [] }
const arjun = { identify: () => Promise.resolve(asArjun) }
const allowed = { ...arjun, can: () => Promise.resolve(true) }
const path = `/circles/${IDS.circle}`

describe('router: who gets in', () => {
  const guarded = Object.entries<Endpoint>(contract).filter(([, e]) => e.access.who !== 'anyone')

  it.each(guarded)('%s refuses a stranger', async (_name, e) => {
    const { send } = testApp()
    const response = await send(e.method, e.path.replaceAll(/:\w+/g, IDS.circle), e.method === 'GET' ? undefined : {})

    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'sign_in_required' })
  })

  it('hides a circle from someone who may not see it, without running the handler', async () => {
    const seeCircle = vi.fn(() => Promise.resolve(circle))
    const response = await testApp({ seeCircle }, arjun).send('GET', path)

    expect(response.status).toBe(404)
    expect(seeCircle).not.toHaveBeenCalled()
  })

  it('asks about the exact action and thing', async () => {
    const can = vi.fn(() => Promise.resolve(true))
    await testApp({ seeCircle: () => Promise.resolve(circle) }, { ...arjun, can }).send('GET', path)

    expect(can).toHaveBeenCalledExactlyOnceWith(asArjun, 'see_circle', { kind: 'circle', id: IDS.circle })
  })

  it('does not let a private link act as a sign-in', async () => {
    const services = { identify: () => Promise.resolve(asAppaWithLink), can: () => Promise.resolve(true) }
    expect((await testApp({}, services).send('GET', path)).status).toBe(401)
    expect((await testApp({}, services).send('GET', '/home')).status).toBe(401)
  })

  it('does not let a signed-in person use a link endpoint', async () => {
    expect((await testApp({}, allowed).send('GET', '/answer')).status).toBe(401)
  })
})

describe('router: what goes in and out', () => {
  it('returns what the contract promises', async () => {
    const response = await testApp({ seeCircle: () => Promise.resolve(circle) }, allowed).send('GET', path)

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual(circle)
  })

  it('never lets an undeclared field out', async () => {
    const leaky = { ...circle, passwordHash: 'secret' }
    const response = await testApp({ seeCircle: () => Promise.resolve(leaky) }, allowed).send('GET', path)

    expect(await response.text()).not.toContain('secret')
  })

  it('refuses a body that does not match', async () => {
    const response = await testApp({}, allowed).send('POST', '/circles', { name: '' })

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'invalid_request' })
  })

  it('refuses a body that is not JSON', async () => {
    const { app } = testApp({}, allowed)
    const headers = { origin: 'https://anvaya.test', 'content-type': 'application/json' }
    expect((await app.request('/circles', { method: 'POST', headers, body: '{' })).status).toBe(400)
  })

  it('uses the id in the path, even if the body names another', async () => {
    const reply = vi.fn(() => Promise.reject(new AppError('not_ready')))
    const said = { kind: 'text', text: 'Really, Appa?' }
    await testApp({ reply }, allowed).send('POST', `/threads/${IDS.thread}/turns`, { said, threadId: IDS.turn })

    expect(reply).toHaveBeenCalledExactlyOnceWith({ threadId: IDS.thread, said }, expect.anything())
  })

  it('refuses a change sent from another website', async () => {
    const { send } = testApp({}, allowed)
    expect((await send('POST', '/circles', {}, { origin: 'https://elsewhere.test' })).status).toBe(403)
  })
})

describe('router: when things go wrong', () => {
  it('passes on a deliberate refusal', async () => {
    const seeCircle = () => Promise.reject(new AppError('link_unusable'))
    const response = await testApp({ seeCircle }, allowed).send('GET', path)

    expect(response.status).toBe(410)
    expect(await response.json()).toEqual({ error: 'link_unusable' })
  })

  it('reports an unexpected error and tells the caller nothing about it', async () => {
    const seeCircle = () => Promise.reject(new Error('password=hunter2'))
    const { send, reported } = testApp({ seeCircle }, allowed)
    const response = await send('GET', path)

    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'internal' })
    expect(reported).toHaveLength(1)
  })

  it('says plainly when an endpoint is not built yet', async () => {
    expect((await testApp({}, allowed).send('GET', path)).status).toBe(501)
  })

  it('answers an unknown address in the same shape', async () => {
    const response = await testApp().send('GET', '/nowhere')
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'not_found' })
  })
})

describe('router: sessions', () => {
  const person = { id: IDS.arjun, name: 'Arjun', language: 'en-IN' as const, joined: true }
  const details = { email: 'arjun@example.com', password: 'correct horse' }

  it('keeps the session where scripts cannot read it', async () => {
    const { send } = testApp({
      signIn: (_input, { setSession }) => {
        setSession('token-123')
        return Promise.resolve(person)
      },
    })
    const response = await send('POST', '/sessions', details)
    const cookie = response.headers.get('set-cookie')

    for (const part of ['__Host-session=token-123', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) {
      expect(cookie).toContain(part)
    }
    expect(await response.text()).not.toContain('token-123')
  })

  it('clears the session on sign-out', async () => {
    const signOut = (_input: object, { setSession }: { setSession: (token: null) => void }) => {
      setSession(null)
      return Promise.resolve({ done: true as const })
    }
    const response = await testApp({ signOut }, arjun).send('DELETE', '/sessions/current')
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0')
  })
})
