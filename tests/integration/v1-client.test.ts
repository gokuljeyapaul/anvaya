import { expect, it } from 'vitest'
import { createClient } from '../../web/src/api/client'
import type { Call } from '../../web/src/api/client'
import { IDS } from '../support/api'
import { setRole } from '../support/circles'
import { closeCircle } from '../support/closing'
import { problem } from '../support/problems'

const BASE = 'https://anvaya.test/api'

/** The web client, talking to a server that always says the same. */
function hearing(answer: () => Response): { call: Call; sent: Request[] } {
  const sent: Request[] = []
  const send: typeof fetch = (url, init) => {
    sent.push(new Request(url, init))
    return Promise.resolve(answer())
  }
  return { call: createClient({ baseUrl: BASE, fetch: send }), sent }
}
const nothing = () => new Response(null, { status: 204 })

it('asks version 1, and sends a body only where there can be one', async () => {
  const { call, sent } = hearing(nothing)
  await call('seeProfile', {})
  await call('signOut', {})
  await call('deleteTurn', { turnId: IDS.turn })
  await call('markHeard', { threadId: IDS.thread })
  await setRole(call, { id: IDS.circle }, IDS.appa, 'core')
  await closeCircle(call, { id: IDS.circle }, 'Raman family', { password: 'made-up' })
  const seen = sent.map(async (one) => [one.method, one.url.replace(BASE, ''), await one.text()])
  expect(await Promise.all(seen)).toEqual([
    ['GET', '/v1/me', ''],
    ['DELETE', '/v1/sessions/current', ''],
    ['DELETE', `/v1/turns/${IDS.turn}`, ''],
    ['DELETE', `/v1/me/news/${IDS.thread}`, ''],
    ['PATCH', `/v1/circles/${IDS.circle}/members/${IDS.appa}`, '{"role":"core"}'],
    ['POST', `/v1/circles/${IDS.circle}/closure`, '{"name":"Raman family","proof":{"password":"made-up"}}'],
  ])
})

it('hands screens the same as ever when it is done, new, or on its way', async () => {
  expect(await hearing(nothing).call('signOut', {})).toEqual({ ok: true, data: { done: true } })
  const circle = { id: IDS.circle, name: 'Raman family', members: [] }
  for (const status of [200, 201, 202]) {
    const { call } = hearing(() => Response.json(circle, { status }))
    expect(await call('startCircle', { name: 'Raman family' })).toEqual({ ok: true, data: circle })
  }
})

it('doesn’t take nothing for an answer where there should be one', async () => {
  expect(await hearing(nothing).call('seeProfile', {})).toEqual({ ok: false, error: 'internal' })
})

it('hands screens the code of a refusal, and whose city is needed, and nothing else', async () => {
  const refusing = (...one: Parameters<typeof problem>) =>
    hearing(() => {
      const headers = { 'content-type': 'application/problem+json' }
      return new Response(JSON.stringify(problem(...one)), { status: one[0], headers })
    })
  expect(await refusing(409, 'circle_full').call('seeProfile', {})).toEqual({ ok: false, error: 'circle_full' })
  const cityNeeded = refusing(409, 'city_needed', { people: [IDS.appa] })
  expect(await cityNeeded.call('seeProfile', {})).toEqual({ ok: false, error: 'city_needed', people: [IDS.appa] })
})
