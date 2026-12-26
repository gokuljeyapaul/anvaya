import { readFile } from 'node:fs/promises'
import { beforeAll, describe, expect, it } from 'vitest'
import { compareContracts } from '../../scripts/release/contract.js'

type Json = string | number | boolean | null | Json[] | { [name: string]: Json | undefined }
/** Where, and what is there afterwards. Without the second, it is gone. A name that ends with + is a list that grows. */
type Edit = [string, Json?]

const post = (kind: string, more: Record<string, Json> = {}): Json => ({
  type: 'object',
  properties: { kind: { type: 'string', const: kind }, id: { type: 'string' }, ...more },
  required: ['kind', 'id', ...Object.keys(more)],
})
const code = (name: string, status: number): Json => ({
  content: {
    'application/problem+json': { schema: { properties: { status: { const: status }, code: { enum: [name] } } } },
  },
})

/** One request with everything in it that can change. */
const made = (): Json => ({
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
                    items: {
                      type: 'array',
                      items: { oneOf: [post('letter'), post('story', { title: { type: 'string' } })] },
                    },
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
const ASK = 'paths|/v1/circles/{circleId}/news|post'
const IN = `${ASK}|requestBody|content|application/json|schema`
const OUT = `${ASK}|responses|200|content|application/json|schema`
const ITEMS = `${OUT}|properties|items|items|oneOf`

function edited(all: Json, edits: Edit[]): Json {
  for (const [where, value] of edits) {
    const names = where.split('|')
    const last = names.pop() ?? ''
    const inside = names.reduce<Json>((at, name) => (at as Record<string, Json>)[name] ?? null, all)
    if (last === '+') (inside as Json[]).push(value ?? null)
    else if (value === undefined) Reflect.deleteProperty(inside as object, last)
    else (inside as Record<string, Json>)[last] = value
  }
  return all
}
const after = (edits: Edit[]) => compareContracts(made(), edited(made(), edits))

const TEXT = { type: 'string' }
const GOES_ON: [string, Edit[], RegExp][] = [
  ['a new request', [['paths|/v1/me', { get: { operationId: 'me', responses: {} } }]], /me.*new request/],
  ['a new field in an answer', [[`${OUT}|properties|city`, TEXT]], /city.*answer/],
  ['something that may be left out', [[`${IN}|properties|title`, TEXT]], /title/],
  ['a new kind in a list', [[`${ITEMS}|+`, post('drawing')]], /kind/],
  ['one more value to send', [[`${IN}|properties|mood|enum|+`, 'proud']], /^$/],
  ['more room for words', [[`${IN}|properties|text|maxLength`, 500]], /^$/],
  ['a new code for a refusal', [['components|responses|too_late', code('too_late', 409)]], /^$/],
  ['less that is needed', [[`${IN}|required`, []]], /^$/],
  ['one value fewer in an answer', [[`${OUT}|properties|status|enum`, ['ready']]], /^$/],
]
const BREAKS: [string, Edit[], RegExp][] = [
  ['a request that is gone', [['paths|/v1/circles/{circleId}/news']], /askNews.*gone/],
  ['a field that is gone from an answer', [[`${OUT}|properties|name`]], /name is gone/],
  ['a field that may be missing now', [[`${OUT}|required`, ['status', 'who', 'items']]], /name may be missing/],
  ['something it has to send now', [[`${IN}|required|+`, 'mood']], /needs mood/],
  [
    'something new that it has to send',
    [
      [`${IN}|properties|title`, TEXT],
      [`${IN}|required|+`, 'title'],
    ],
    /needs title/,
  ],
  ['a needed one in the address', [[`${ASK}|parameters|1|required`, true]], /needs before/],
  ['something that is no longer taken', [[`${IN}|properties|mood`]], /mood is gone/],
  ['a value that is no longer taken', [[`${IN}|properties|mood|enum`, ['sad']]], /no longer takes glad/],
  ['a new value in a fixed list', [[`${OUT}|properties|status|enum|+`, 'lost']], /status can be lost/],
  ['nothing where there was always something', [[`${OUT}|properties|name|type`, ['string', 'null']]], /name/],
  ['no more leaving it empty', [[`${IN}|properties|city|type`, 'string']], /city/],
  ['less room for words', [[`${IN}|properties|text|maxLength`, 100]], /text has a stricter maxLength/],
  ['a limit where there was none', [[`${IN}|properties|mood|maxLength`, 3]], /mood has a stricter maxLength/],
  ['another type', [[`${OUT}|properties|name|type`, 'integer']], /name was string and is integer/],
  ['a change in a shared shape', [['components|schemas|Who|properties|id']], /who\.id is gone/],
  ['a field gone from one kind in a list', [[`${ITEMS}|1|properties|id`]], /items\.id is gone/],
  ['a field gone that only this kind had', [[`${ITEMS}|1|properties|title`]], /items\.title is gone/],
  ['another status', [[`${ASK}|responses|202`, { description: 'Later' }]], /answers 202/],
  ['another status for a refusal', [['components|responses|not_found', code('not_found', 410)]], /was 404 and is 410/],
  ['other people who may ask', [[`${ASK}|security`, [{ link: [] }]]], /somebody else/],
  ['something this comparison does not know', [[`${IN}|properties|text|multipleOf`, 7]], /multipleOf/],
]

describe('a screen that is still open', () => {
  it('has nothing to fear when nothing changed', () => {
    expect(after([])).toEqual({ broken: [], added: [] })
  })

  it('does not care what we call something in an address', () => {
    const now = JSON.parse(JSON.stringify(made()).replaceAll('{circleId}', '{id}')) as Json
    expect(compareContracts(made(), now)).toEqual({ broken: [], added: [] })
  })

  it.each(GOES_ON)('goes on working after %s', (_what, edits, said) => {
    const { broken, added } = after(edits)
    expect(broken).toEqual([])
    expect(added.join('\n')).toMatch(said)
  })

  it.each(BREAKS)('would break on %s', (_what, edits, said) => {
    expect(after(edits).broken.join('\n')).toMatch(said)
  })
})

describe('our own contract', () => {
  let real = ''
  beforeAll(async () => {
    real = await readFile(new URL('../../docs/openapi.json', import.meta.url), 'utf8')
  })
  const read = () => JSON.parse(real) as { paths: Record<string, object> }

  it('is the same as itself', () => {
    expect(compareContracts(read(), read())).toEqual({ broken: [], added: [] })
  })

  it('notices every request that would be taken away', () => {
    for (const [path, methods] of Object.entries(read().paths)) {
      const now = read()
      Reflect.deleteProperty(now.paths, path)
      expect(compareContracts(read(), now).broken, path).toHaveLength(Object.keys(methods).length)
    }
  })
})
