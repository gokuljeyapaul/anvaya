import { readFile } from 'node:fs/promises'
import { beforeAll, describe, expect, it } from 'vitest'
import { compareContracts } from '../../scripts/release/contract.js'

// Made only of what the tests change, so any depth is fine.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any

const post = (kind: string, more: object = {}) => ({
  type: 'object',
  properties: { kind: { type: 'string', const: kind }, id: { type: 'string' }, ...more },
  required: ['kind', 'id', ...Object.keys(more)],
})
const code = (name: string, status: number) => ({
  content: {
    'application/problem+json': { schema: { properties: { status: { const: status }, code: { enum: [name] } } } },
  },
})

/** One request with everything in it that can change. */
const made = (): Loose => ({
  paths: {
    '/v1/circles/{circleId}/news': {
      post: {
        operationId: 'askNews',
        security: [{ session: [] }],
        parameters: [
          { in: 'path', name: 'circleId', required: true, schema: { type: 'string' } },
          { in: 'query', name: 'before', required: false, schema: { type: 'string' } },
        ],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  text: { type: 'string', maxLength: 200 },
                  mood: { type: 'string', enum: ['sad', 'glad'] },
                  city: { type: ['string', 'null'] },
                },
                required: ['text'],
              },
            },
          },
        },
        responses: {
          200: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', enum: ['ready', 'checking'] },
                    name: { type: 'string' },
                    who: { $ref: '#/components/schemas/Who' },
                    items: { type: 'array', items: { oneOf: [post('letter'), post('story')] } },
                  },
                  required: ['status', 'name', 'who', 'items'],
                },
              },
            },
          },
          404: { $ref: '#/components/responses/not_found' },
        },
      },
    },
  },
  components: {
    responses: { not_found: code('not_found', 404) },
    schemas: {
      Who: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          asked: { anyOf: [{ $ref: '#/components/schemas/Who' }, { type: 'null' }] },
        },
        required: ['id', 'asked'],
      },
    },
  },
})
const ask = (all: Loose): Loose => all.paths['/v1/circles/{circleId}/news'].post
const input = (all: Loose): Loose => ask(all).requestBody.content['application/json'].schema
const answer = (all: Loose): Loose => ask(all).responses[200].content['application/json'].schema

function after(change: (all: Loose) => void) {
  const now = made()
  change(now)
  return compareContracts(made(), now)
}

describe('a screen that is still open', () => {
  it('has nothing to fear when nothing changed', () => {
    expect(after(() => undefined)).toEqual({ broken: [], added: [] })
  })

  it.each<[string, (all: Loose) => void, RegExp]>([
    [
      'a new request',
      (all) => (all.paths['/v1/me'] = { get: { operationId: 'me', responses: {} } }),
      /me.*new request/,
    ],
    ['a new field in an answer', (all) => (answer(all).properties.city = { type: 'string' }), /city.*answer/],
    ['something that may be left out', (all) => (input(all).properties.title = { type: 'string' }), /title/],
    ['a new kind in a list', (all) => answer(all).properties.items.items.oneOf.push(post('drawing')), /kind/],
    ['one more value to send', (all) => input(all).properties.mood.enum.push('proud'), /^$/],
    ['more room for words', (all) => (input(all).properties.text.maxLength = 500), /^$/],
    ['a new code for a refusal', (all) => (all.components.responses.too_late = code('too_late', 409)), /^$/],
    ['less that is needed', (all) => (input(all).required = []), /^$/],
    ['one value fewer in an answer', (all) => answer(all).properties.status.enum.pop(), /^$/],
    [
      'another name for what is in the address',
      (all) => {
        all.paths['/v1/circles/{id}/news'] = all.paths['/v1/circles/{circleId}/news']
        delete all.paths['/v1/circles/{circleId}/news']
      },
      /^$/,
    ],
  ])('goes on working after %s', (_what, change, said) => {
    const { broken, added } = after(change)
    expect(broken).toEqual([])
    expect(added.join('\n')).toMatch(said)
  })

  it.each<[string, (all: Loose) => void, RegExp]>([
    ['a request that is gone', (all) => delete all.paths['/v1/circles/{circleId}/news'], /askNews.*gone/],
    ['a field that is gone from an answer', (all) => delete answer(all).properties.name, /name is gone/],
    [
      'a field that may be missing now',
      (all) => (answer(all).required = ['status', 'who', 'items']),
      /name may be missing/,
    ],
    ['something it has to send now', (all) => input(all).required.push('mood'), /needs mood/],
    [
      'something new that it has to send',
      (all) => {
        input(all).properties.title = { type: 'string' }
        input(all).required.push('title')
      },
      /needs title/,
    ],
    ['a needed one in the address', (all) => (ask(all).parameters[1].required = true), /needs before/],
    ['something that is no longer taken', (all) => delete input(all).properties.mood, /mood is gone/],
    ['a value that is no longer taken', (all) => input(all).properties.mood.enum.pop(), /no longer takes glad/],
    [
      'a new value where an answer has a fixed list',
      (all) => answer(all).properties.status.enum.push('lost'),
      /status can be lost/,
    ],
    [
      'nothing where there was always something',
      (all) => (answer(all).properties.name.type = ['string', 'null']),
      /name/,
    ],
    ['no more leaving it empty', (all) => (input(all).properties.city.type = 'string'), /city/],
    ['less room for words', (all) => (input(all).properties.text.maxLength = 100), /text has a stricter maxLength/],
    [
      'a limit where there was none',
      (all) => (input(all).properties.mood.maxLength = 3),
      /mood has a stricter maxLength/,
    ],
    ['another type', (all) => (answer(all).properties.name = { type: 'integer' }), /name was string and is integer/],
    ['a change in a shared shape', (all) => delete all.components.schemas.Who.properties.id, /who\.id is gone/],
    [
      'a field gone from one kind in a list',
      (all) => delete answer(all).properties.items.items.oneOf[1].properties.id,
      /items\.id is gone/,
    ],
    [
      'another status',
      (all) => {
        ask(all).responses[202] = ask(all).responses[200]
        delete ask(all).responses[200]
      },
      /answers 202/,
    ],
    [
      'another status for a refusal',
      (all) => (all.components.responses.not_found = code('not_found', 410)),
      /not_found was 404 and is 410/,
    ],
    ['other people who may ask', (all) => (ask(all).security = [{ link: [] }]), /somebody else/],
    [
      'something that this comparison does not know',
      (all) => (input(all).properties.text.multipleOf = 7),
      /multipleOf/,
    ],
  ])('would break on %s', (_what, change, said) => {
    expect(after(change).broken.join('\n')).toMatch(said)
  })
})

describe('our own contract', () => {
  let real = ''
  beforeAll(async () => {
    real = await readFile(new URL('../../docs/openapi.json', import.meta.url), 'utf8')
  })

  it('is the same as itself', () => {
    expect(compareContracts(JSON.parse(real), JSON.parse(real))).toEqual({ broken: [], added: [] })
  })

  it('notices every request that would be taken away', () => {
    const { paths } = JSON.parse(real) as Loose
    for (const path of Object.keys(paths as object)) {
      const now = JSON.parse(real) as Loose
      const many = Object.keys(now.paths[path] as object).length
      delete now.paths[path]
      expect(compareContracts(JSON.parse(real), now).broken, path).toHaveLength(many)
    }
  })
})
