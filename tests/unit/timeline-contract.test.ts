import { contract, ERROR_STATUS } from '@anvaya/shared'
import { expect, it } from 'vitest'
import { createClient } from '../../web/src/api/client'
import { seeCircleTimeline } from '../support/timelines'

const all = new Map<string, unknown>(Object.entries(contract))

it.each([
  ['createPost', 'POST', '/posts', { who: 'signed_in' }],
  ['seePost', 'GET', '/posts/:postId', { who: 'member', action: 'see_post', thing: 'post' }],
  ['deletePost', 'DELETE', '/posts/:postId', { who: 'member', thing: 'post' }],
  ['sharePost', 'PUT', '/posts/:postId/circles/:circleId', { who: 'member', thing: 'post' }],
  ['unsharePost', 'DELETE', '/posts/:postId/circles/:circleId', { who: 'member', thing: 'post' }],
  ['seeTimeline', 'GET', '/me/timeline', { who: 'signed_in' }],
  ['seeCircleTimeline', 'GET', '/circles/:circleId/timeline', { who: 'member', action: 'see_circle' }],
])('offers %s at %s %s', (name, method, path, access) => {
  expect(all.get(name)).toMatchObject({ method, path, access })
})

it('says when media still belongs to something', () => {
  expect(ERROR_STATUS).toMatchObject({ media_in_use: 409 })
})

it('sends what a page needs in its address, and nothing that was not asked for', async () => {
  const asked: URL[] = []
  const call = createClient({
    baseUrl: 'https://api.anvaya.test',
    fetch: (url) => {
      asked.push(new URL(url instanceof Request ? url.url : url))
      return Promise.resolve(Response.json({ items: [], next: null }))
    },
  })
  const circle = { id: crypto.randomUUID() } as Parameters<typeof seeCircleTimeline>[1]
  await seeCircleTimeline(call, circle, { before: 'a+b/c=&d', limit: 5 })
  await seeCircleTimeline(call, circle, { before: undefined as never })
  expect(asked.map(({ pathname }) => pathname)).toEqual(Array(2).fill(`/v1/circles/${circle.id}/timeline`))
  expect(Object.fromEntries(asked[0]?.searchParams ?? [])).toEqual({ before: 'a+b/c=&d', limit: '5' })
  expect(asked[1]?.search).toBe('')
})
