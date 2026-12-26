import { readFile } from 'node:fs/promises'
import { Change, ERROR_STATUS } from '@anvaya/shared'
import { beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { linkTokenFrom, sessionTokenFrom } from '../../api/src/http/session'
import { ENDPOINTS, made, objectsIn, operationsIn, pointedAt, problemOf, schemaOf } from '../support/openapi'
import type { Document, Json, Listed } from '../support/openapi'
import { problem } from '../support/problems'
import { REQUESTS, statusesOf } from '../support/requests'

const FILE = new URL('../../docs/openapi.json', import.meta.url)
const CODES = Object.entries<number>(ERROR_STATUS)

/** What a phone says itself, when it proves who is holding it. */
const SAID: string[] = Change.options
/** Of can(). The short ones, such as `reply`, are names of other things as well. */
const RULES = ENDPOINTS.flatMap(({ access }) => (access.who === 'member' ? [access.action] : [])).filter(
  (rule) => rule.includes('_') && !SAID.includes(rule),
)

let document: Document
let all: Listed[]
beforeAll(async () => {
  // While there is none, each test says so by itself.
  document = await made().catch(() => ({ openapi: '', info: {}, paths: {} }))
  all = operationsIn(document)
})
const called = (name: string): Listed => {
  const found = all.find(({ operationId }) => operationId === name)
  expect(found, `${name} in the document`).toBeDefined()
  return found ?? ({} as Listed)
}
/** Who, by name, does something that isn't as it should be. Names say more than a row of failures. */
const wrongIn = (isWrong: (endpoint: (typeof ENDPOINTS)[number], operation: Listed) => boolean) => {
  expect(all.map(({ operationId }) => operationId).toSorted()).toEqual(ENDPOINTS.map(({ name }) => name).toSorted())
  return ENDPOINTS.filter((endpoint) => isWrong(endpoint, called(endpoint.name))).map(({ name }) => name)
}
const same = (one: unknown[], other: unknown[]) => JSON.stringify(one.toSorted()) === JSON.stringify(other.toSorted())
/** Reads a schema the way another team's tools would. */
const reads = (schema: Json | undefined) => z.fromJSONSchema(schema ?? false)

it('docs/openapi.json is what the contract says now', async () => {
  const written = await readFile(FILE, 'utf8').catch(() => 'null')
  const isNow = JSON.stringify(JSON.parse(written)) === JSON.stringify(await made())
  expect(isNow, 'docs/openapi.json is old. Run `npm run openapi`, and commit what it writes').toBe(true)
  const { scripts } = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8')) as {
    scripts: Record<string, string>
  }
  expect(scripts).toHaveProperty('openapi')
})

describe('every endpoint', () => {
  it('is there once, by its own name, and nothing else is', () => {
    const listed = all.map(({ operationId, method, address }) => `${operationId}: ${method} ${address}`)
    expect(listed.toSorted()).toEqual(
      ENDPOINTS.map(({ name, method, address }) => `${name}: ${method} ${address}`).toSorted(),
    )
  })

  it('has what is in its address, and what follows the "?" of a GET', () => {
    expect(
      wrongIn(({ method, inPath, others }, { parameters = [] }) => {
        const named = (place: string) => parameters.filter((one) => one.in === place).map(({ name }) => name)
        const expected = method === 'GET' ? others : []
        return (
          !same(named('path'), inPath) ||
          !same(named('query'), expected) ||
          parameters.some((one) => !('schema' in one))
        )
      }),
    ).toEqual([])
  })

  it('has everything else in a JSON body, or no body when there is nothing', () => {
    expect(
      wrongIn(({ method, others }, { requestBody }) => {
        if (method === 'GET' || others.length === 0) return requestBody !== undefined
        return !same(Object.keys(schemaOf(requestBody)?.properties ?? {}), others)
      }),
    ).toEqual([])
  })

  it('needs exactly what the server refuses to go without', () => {
    expect(
      wrongIn(({ method, inPath, others, isNeeded }, { parameters = [], requestBody }) => {
        const needed = others.filter(isNeeded)
        const said = parameters.filter(({ required }) => required).map(({ name }) => name)
        if (method === 'GET') return !same(said, [...inPath, ...needed])
        const inBody = (schemaOf(requestBody)?.required ?? []) as string[]
        return !same(said, inPath) || !same(inBody, needed) || (needed.length > 0 && requestBody?.required !== true)
      }),
    ).toEqual([])
  })

  it('says in a line what it is for, and what it belongs to', () => {
    expect(
      wrongIn(({ name }, { summary = '', tags = [] }) => {
        // Its name again would tell nobody anything.
        return tags.length === 0 || summary.length > 120 || summary.split(' ').length < 2 || summary === name
      }),
    ).toEqual([])
  })

  it('says where something new is', () => {
    const places = all.flatMap(({ operationId, responses }) =>
      Object.entries(responses).flatMap(([status, { headers = {} }]) =>
        Object.keys(headers).some((name) => name.toLowerCase() === 'location') ? [`${operationId} ${status}`] : [],
      ),
    )
    const expected = Object.entries(REQUESTS).flatMap(([name, { gives, later, at }]) =>
      at === undefined ? [] : [`${name} ${String(Math.max(gives, later ?? 0))}`],
    )
    expect(places.toSorted()).toEqual(expected.toSorted())
  })

  it('says what it answers', () => {
    expect(
      wrongIn(({ name, output }, { responses }) => {
        const ways = Object.keys(responses).filter((status) => status.startsWith('2'))
        const asked = REQUESTS[name]
        if (!asked || !same(ways, statusesOf(asked).map(String))) return true
        return ways.some((way) => {
          const answer = schemaOf(responses[way])
          if (way === '204') return responses[way]?.content !== undefined
          if (!answer) return true
          return output instanceof z.ZodObject && !same(Object.keys(answer.properties ?? {}), Object.keys(output.shape))
        })
      }),
    ).toEqual([])
  })
})

describe('shapes', () => {
  const id = crypto.randomUUID()

  it('of what is sent are as the server takes them, before it changes anything', () => {
    const letter = { circleId: id, to: { personId: id }, text: null, mediaIds: [id], sendAs: 'post' }
    const body = reads(schemaOf(called('sendLetter').requestBody))
    for (const right of [letter, { ...letter, to: 'everyone', sendAs: { at: '2026-12-30T09:00:00Z' }, draftId: id }]) {
      expect(body.safeParse(right).success, JSON.stringify(right)).toBe(true)
    }
    for (const wrong of [{ to: 'nobody' }, { text: 5 }, { mediaIds: ['x'] }, { sendAs: 'later' }]) {
      expect(body.safeParse({ ...letter, ...wrong }).success, JSON.stringify(wrong)).toBe(false)
    }
  })

  it('of what is in an address say how a page is asked for, and that an id is a UUID', () => {
    const { parameters = [] } = called('seeCircleTimeline')
    const schemaFor = (name: string) => parameters.find((one) => one.name === name)?.schema
    expect(schemaFor('limit')).toMatchObject({ type: 'integer', minimum: 1, maximum: 50, default: 20 })
    expect(schemaFor('order')).toMatchObject({ enum: ['arrived', 'happened'], default: 'arrived' })
    expect(schemaFor('circleId')).toMatchObject({ type: 'string', format: 'uuid' })
  })

  it('of an answer have every field the server sends, and null where it may be', () => {
    const answer = reads(schemaOf(called('seeProfile').responses['200']))
    const person = { id, name: 'Raman', language: 'ta-IN', joined: true, city: null, timeZone: null, pictureId: null }
    expect(answer.safeParse(person).success).toBe(true)
    expect(answer.safeParse({ ...person, pictureId: undefined }).success).toBe(false)
  })
})

describe('who may call', () => {
  /** What a request has to bring along, as [where, name]. */
  const brings = ({ security = document.security ?? [] }: Listed) =>
    security.map((one) =>
      Object.keys(one)
        .map((name) => {
          const { type, in: place, name: called } = document.components?.securitySchemes?.[name] ?? {}
          return [type, place, called].join(' ')
        })
        .toSorted(),
    )

  it('each says it: nobody in particular, whoever has a private link or an invitation, or somebody signed in', () => {
    const NEEDS: Partial<Record<string, string[][]>> = {
      anyone: [],
      link_holder: [['apiKey header x-anvaya-link']],
      invitation_holder: [['apiKey header x-anvaya-invitation']],
      invited_member: [['apiKey cookie __Host-session', 'apiKey header x-anvaya-invitation']],
      signed_in: [['apiKey cookie __Host-session']],
      child_view: [['apiKey cookie __Host-session']],
      member: [['apiKey cookie __Host-session']],
      admin: [['apiKey cookie __Host-admin']],
      admin_to_be: [['apiKey cookie __Host-session']],
    }
    expect(
      wrongIn(({ access }, operation) => JSON.stringify(brings(operation)) !== JSON.stringify(NEEDS[access.who])),
    ).toEqual([])
  })

  it('by the names that the server reads', () => {
    const headers = { 'x-anvaya-link': 'a-link', cookie: '__Host-session=a-session' }
    const request = new Request('https://anvaya.test/', { headers })
    expect([linkTokenFrom(request), sessionTokenFrom(request)]).toEqual(['a-link', 'a-session'])
    const schemes = Object.values(document.components?.securitySchemes ?? {})
    expect(schemes.map(({ name }) => name).toSorted()).toEqual([
      '__Host-admin',
      '__Host-session',
      'x-anvaya-invitation',
      'x-anvaya-link',
    ])
  })
})

describe('when something is refused', () => {
  const codesIn = (schema: Json | undefined) => {
    const { code } = (schema?.properties ?? {}) as Record<string, Json | undefined>
    return (code?.enum ?? (code?.const === undefined ? [] : [code.const])) as string[]
  }

  it('each says every code there is, under its status or with all the others', () => {
    const missing = wrongIn((_endpoint, { responses }) =>
      CODES.some(
        ([code, status]) => !codesIn(problemOf(responses[String(status)] ?? responses.default)).includes(code),
      ),
    )
    expect(missing).toEqual([])
  })

  it('is the usual shape, with whose city is missing, and always a code', () => {
    const { responses } = called('sendLetter')
    const refusal = reads(problemOf(responses['409'] ?? responses.default))
    expect(refusal.safeParse(problem(409, 'city_needed', { people: [crypto.randomUUID()] })).success).toBe(true)
    expect(refusal.safeParse(problem(409, 'circle_full')).success).toBe(true)
    expect(refusal.safeParse({ ...problem(409, 'city_needed'), code: undefined }).success).toBe(false)
    expect(refusal.safeParse({ error: 'circle_full' }).success).toBe(false)
  })
})

describe('as OpenAPI 3.1', () => {
  it('has what every document needs', () => {
    expect(document.openapi).toMatch(/^3\.1\.\d+$/)
    expect(document.info).toMatchObject({ title: expect.any(String) as string, version: expect.any(String) as string })
    expect(JSON.parse(JSON.stringify(document))).toEqual(document)
    const nameless = all.filter(({ responses }) =>
      Object.values(responses).some(({ description }) => typeof description !== 'string'),
    )
    expect(
      nameless.map(({ operationId }) => operationId),
      'an answer without a description',
    ).toEqual([])
  })

  it('points only to what is there, and names each thing once', () => {
    const objects = objectsIn(document)
    const refs = objects.flatMap(({ one }) => (typeof one.$ref === 'string' ? [one.$ref] : []))
    expect(refs.filter((ref) => pointedAt(document, ref) === undefined)).toEqual([])
    expect(new Set(all.map(({ operationId }) => operationId)).size).toBe(ENDPOINTS.length)
    for (const kind of Object.values(document.components ?? {})) {
      for (const name of Object.keys(kind ?? {})) expect(name).toMatch(/^[\w.-]+$/)
    }
  })

  it('has nothing in a schema that belongs to a file of its own, or to OpenAPI 3.0', () => {
    expect(all.length).toBeGreaterThan(0)
    // Under `properties` these would be names of ours.
    const odd = objectsIn(document).filter(
      ({ under, one }) =>
        under !== 'properties' && ['$schema', '$id', 'nullable', '~standard'].some((key) => key in one),
    )
    expect(odd).toEqual([])
  })
})

it('gives nothing away: no address but /api, no setting, no rule of ours, and no way in that isn’t for screens', async () => {
  expect(document.servers?.map(({ url }) => url)).toEqual(['/api'])
  for (const text of [JSON.stringify(document), await readFile(FILE, 'utf8').catch(() => '')]) {
    expect(text).not.toMatch(/:\/\//)
    expect(text).not.toMatch(/\w@\w+\.\w/)
    expect(text).not.toMatch(/dabll|localhost|\.workers\.dev/i)
    // Such as LINK_SECRET.
    expect(text).not.toMatch(/\b[A-Z][A-Z0-9]+_[A-Z0-9_]+\b/)
    expect(text).not.toMatch(/x-internal|callbacks|\/health/i)
    for (const rule of RULES) expect(text).not.toContain(`"${rule}"`)
  }
})
