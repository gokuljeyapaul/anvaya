import { ERROR_STATUS } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { createClient } from '../../web/src/api/client'
import type { Call } from '../../web/src/api/client'
import { IDS } from '../support/api'
import { setRole } from '../support/circles'
import { closeCircle } from '../support/closing'
import { markHeard, seeNews } from '../support/home'
import { seeMemory } from '../support/memories'
import { problem } from '../support/problems'
import type { Entry } from '../support/timelines'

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
  await markHeard(call, IDS.thread, IDS.turn)
  await setRole(call, { id: IDS.circle }, IDS.appa, 'core')
  await closeCircle(call, { id: IDS.circle }, 'Raman family', { password: 'made-up' })
  const seen = sent.map(async (one) => [one.method, one.url.replace(BASE, ''), await one.text()])
  expect(await Promise.all(seen)).toEqual([
    ['GET', '/v1/me', ''],
    ['DELETE', '/v1/sessions/current', ''],
    ['DELETE', `/v1/turns/${IDS.turn}`, ''],
    ['PUT', `/v1/me/news/${IDS.thread}`, `{"turnId":"${IDS.turn}"}`],
    ['PATCH', `/v1/circles/${IDS.circle}/members/${IDS.appa}`, '{"role":"core"}'],
    ['POST', `/v1/circles/${IDS.circle}/closure`, '{"name":"Raman family","proof":{"password":"made-up"}}'],
  ])
})

it('hands screens the same as ever when it is done, new, or on its way', async () => {
  expect(await hearing(nothing).call('signOut', {})).toEqual({ ok: true, data: { done: true } })
  const circle = { id: IDS.circle, name: 'Raman family', members: [], withoutChildren: false }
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

describe('an app from before', () => {
  const at = '2026-12-30T09:00:00.000Z'
  const from = { personId: IDS.appa, name: 'Raman' }
  const entry = (kind: string, id: string): Entry & Record<string, unknown> => ({
    ...{ id, kind, from, arrivedAt: at, happened: null, circles: [], private: false, isNew: false },
    ...{ post: null, letter: null, memory: null, turn: { threadId: IDS.thread, turnId: id } },
  })
  const answering = (body: object) => hearing(() => Response.json(body)).call

  it('skips a kind it doesn’t know, and shows the rest of a timeline, in order, with its next page', async () => {
    const items = [entry('story', IDS.turn), { ...entry('song', IDS.thread), song: {} }, entry('question', IDS.appa)]
    const page = { items, next: 'more' }
    for (const seen of [
      await answering(page)('seeTimeline', {}),
      await answering(page)('seeCircleTimeline', { circleId: IDS.circle }),
    ]) {
      expect(seen).toMatchObject({ ok: true, data: { items: [{ id: IDS.turn }, { id: IDS.appa }], next: 'more' } })
    }
    // Nothing it knows on this page, and still a way to the next.
    const songs = { items: [entry('song', IDS.thread)], next: 'more' }
    expect(await answering(songs)('seeTimeline', {})).toEqual({ ok: true, data: { items: [], next: 'more' } })
  })

  it('skips one in the news and in a memory too', async () => {
    const news = (kind: string) => ({
      ...{ kind, circleId: IDS.circle, circleName: 'Raman family', threadId: IDS.thread, turnId: IDS.turn },
      ...{ from, arrivedAt: at, createdAt: at },
    })
    const some = { items: [news('song'), news('story')], next: null }
    expect(await seeNews(answering(some))).toMatchObject({ ok: true, data: { items: [{ kind: 'story' }] } })

    const thing = (kind: string) => ({ kind, id: IDS.turn, post: null, letter: null, media: null, turn: null })
    const memory = {
      ...{ id: IDS.turn, owner: from, title: 'Summer', text: null, happened: null, circles: null, createdAt: null },
      ...{ changedAt: null, things: [thing('song'), thing('turn')], someForOthers: false },
    }
    const seen = await seeMemory(answering(memory), IDS.turn)
    expect(seen).toMatchObject({ ok: true, data: { title: 'Summer', things: [{ kind: 'turn' }] } })
  })

  it.each([400, 401, 403, 404, 409, 410, 429])('goes by the status %i of a refusal it doesn’t know', async (status) => {
    const { call } = hearing(() =>
      Response.json({ type: 'about:blank', title: 'New', status, code: 'new' }, { status }),
    )
    const seen = await call('seeProfile', {})
    if (seen.ok || seen.error === 'offline') throw new Error('That was refused')
    expect(ERROR_STATUS[seen.error]).toBe(status)
    // Some screens do more than say so.
    if (status === 401) expect(seen.error).toBe('sign_in_required')
    expect(seen.error).not.toBe('child_view_open')
  })

  it('takes any other refusal for a wrong request, and trouble at our end for trouble', async () => {
    for (const [status, error] of [
      [422, 'invalid_request'],
      [502, 'internal'],
    ] as const) {
      const body = { type: 'about:blank', title: 'New', status, code: 'new' }
      expect(await hearing(() => Response.json(body, { status })).call('seeProfile', {})).toEqual({ ok: false, error })
    }
  })
})
