import { contract } from '@anvaya/shared'
import type { CircleId } from '@anvaya/shared'
import { expect, it } from 'vitest'
import { createClient } from '../../web/src/api/client'
import { closeAccount, closeCircle } from '../support/closing'

const all = new Map<string, unknown>(Object.entries(contract))

it.each([
  ['closeCircle', '/circles/:circleId', { who: 'member', action: 'close_circle', thing: 'circle' }],
  ['closeAccount', '/me', { who: 'signed_in' }],
])('offers %s as DELETE %s', (name, path, access) => {
  expect(all.get(name)).toMatchObject({ method: 'DELETE', path, access })
})

it('sends a password or a name inside the request, never in its address, where it would be logged', async () => {
  const sent: Request[] = []
  const call = createClient({
    baseUrl: 'https://api.anvaya.test',
    fetch: (url, init) => {
      sent.push(new Request(url, init))
      return Promise.resolve(Response.json({ done: true }))
    },
  })
  const id = crypto.randomUUID() as string as CircleId
  await closeAccount(call, { password: 'murukku-1996' })
  await closeAccount(call, { email: 'arjun@example.com' })
  await closeCircle(call, { id }, 'Raman family')
  expect(sent.map(({ method, url }) => `${method} ${url}`)).toEqual([
    'DELETE https://api.anvaya.test/me',
    'DELETE https://api.anvaya.test/me',
    `DELETE https://api.anvaya.test/circles/${id}`,
  ])
  expect(await Promise.all(sent.map((request) => request.json()))).toEqual([
    { password: 'murukku-1996' },
    { email: 'arjun@example.com' },
    { name: 'Raman family' },
  ])
})
