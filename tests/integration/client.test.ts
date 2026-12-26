import { describe, expect, it } from 'vitest'
import { createClient } from '../../web/src/api/client'
import { asArjun, IDS, testApp, WEB_ORIGIN } from '../support/api'
import { problem } from '../support/problems'

/** The real client talking to the real router, with no network between them. */
function connect(...args: Parameters<typeof testApp>) {
  const { app } = testApp(...args)
  const viaApp: typeof fetch = async (url, init) => {
    const request = new Request(url, init)
    request.headers.set('origin', WEB_ORIGIN)
    return app.request(request)
  }
  return createClient({ baseUrl: 'https://api.anvaya.test', linkToken: 'link-token', fetch: viaApp })
}

const allowed = { identify: () => Promise.resolve(asArjun), can: () => Promise.resolve(true) }

describe('web client', () => {
  it('fills in the path and returns typed data', async () => {
    const call = connect(
      {
        seeCircle: ({ circleId }) =>
          Promise.resolve({ id: circleId, name: 'Raman family', members: [], withoutChildren: false }),
      },
      allowed,
    )

    expect(await call('seeCircle', { circleId: IDS.circle })).toEqual({
      ok: true,
      data: { id: IDS.circle, name: 'Raman family', members: [], withoutChildren: false },
    })
  })

  it('sends a body', async () => {
    const call = connect(
      { startCircle: ({ name }) => Promise.resolve({ id: IDS.circle, name, members: [], withoutChildren: false }) },
      allowed,
    )
    const teller = { name: 'Raman', callName: 'Appa', language: 'ta-IN' as const }

    expect(await call('startCircle', { name: 'Raman family', teller })).toMatchObject({
      ok: true,
      data: { name: 'Raman family' },
    })
  })

  it('hands back the reason for a refusal', async () => {
    expect(await connect()('seeProfile', {})).toEqual({ ok: false, error: 'sign_in_required' })
  })

  it('sends the link token only to the answering endpoints', async () => {
    const seen: [string, string | null][] = []
    const spy: typeof fetch = (url, init) => {
      const request = new Request(url, init)
      seen.push([new URL(request.url).pathname, request.headers.get('x-anvaya-link')])
      return Promise.resolve(Response.json(problem(501, 'not_ready'), { status: 501 }))
    }
    const call = createClient({ baseUrl: 'https://api.anvaya.test', linkToken: 'link-token', fetch: spy })
    await call('seeQuestion', {})
    await call('seeProfile', {})

    expect(seen).toEqual([
      ['/v1/question', 'link-token'],
      ['/v1/me', null],
    ])
  })

  it('says offline when the network fails', async () => {
    const call = createClient({
      baseUrl: 'https://api.anvaya.test',
      fetch: () => Promise.reject(new TypeError('failed')),
    })
    expect(await call('seeProfile', {})).toEqual({ ok: false, error: 'offline' })
  })

  it('treats an answer that breaks the contract as an internal error', async () => {
    const call = createClient({
      baseUrl: 'https://api.anvaya.test',
      fetch: () => Promise.resolve(Response.json({ name: 5 })),
    })
    expect(await call('seeProfile', {})).toEqual({ ok: false, error: 'internal' })
  })
})
