import { expect, it } from 'vitest'
import { serverIn } from './support/database'

it.each([
  ['missing', undefined],
  ['empty', ''],
  ['not an address', 'localhost'],
  ['somewhere else', 'postgres://anvaya@db.example.com:5432/postgres'],
  ['somewhere that only looks like here', 'postgres://anvaya@localhost.example.com/postgres'],
  ['somewhere else after all', 'postgres://localhost/postgres?host=db.example.com'],
])('never run against a Postgres that is %s', (_what, url) => {
  expect(() => serverIn({ POSTGRES_URL: url })).toThrow('POSTGRES_URL')
})

it('run against one on this machine', () => {
  expect(serverIn({ POSTGRES_URL: 'postgres://postgres:made-up@127.0.0.1:5432/postgres' }).port).toBe('5432')
})
