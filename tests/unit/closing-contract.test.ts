import { contract } from '@anvaya/shared'
import type { CircleId } from '@anvaya/shared'
import { expect, it } from 'vitest'
import { createClient } from '../../web/src/api/client'
import { closeAccount, closeCircle } from '../support/closing'

const all = new Map<string, unknown>(Object.entries(contract))

it.each([
  ['closeCircle', '/circles/:circleId/closure', { who: 'member', action: 'close_circle', thing: 'circle' }],
  ['closeAccount', '/me/closure', { who: 'signed_in' }],
])('offers %s as POST %s', (name, path, access) => {
  expect(all.get(name)).toMatchObject({ method: 'POST', path, access })
})

it('sends a password or a name inside the request, never in its address, where it would be logged', async () => {
  const sent: Request[] = []
  const call = createClient({
    baseUrl: 'https://api.anvaya.test',
    fetch: (url, init) => {
      sent.push(new Request(url, init))
      return Promise.resolve(new Response(null, { status: 204 }))
    },
  })
  const id = crypto.randomUUID() as string as CircleId
  await closeAccount(call, { password: 'murukku-1996' })
  await closeAccount(call, { email: 'arjun@example.com' })
  await closeCircle(call, { id }, 'Raman family')
  expect(sent.map(({ method, url }) => `${method} ${url}`)).toEqual([
    'POST https://api.anvaya.test/v1/me/closure',
    'POST https://api.anvaya.test/v1/me/closure',
    `POST https://api.anvaya.test/v1/circles/${id}/closure`,
  ])
  expect(await Promise.all(sent.map((request) => request.json()))).toEqual([
    { password: 'murukku-1996' },
    { email: 'arjun@example.com' },
    { name: 'Raman family' },
  ])
})
