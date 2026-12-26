import {
  API_VERSION,
  contract,
  ERROR_CONTENT_TYPE,
  ERROR_STATUS,
  errorBody,
  INVITATION_HEADER,
  LINK_HEADER,
} from '@anvaya/shared'
import * as shared from '@anvaya/shared'
import type { Endpoint, ErrorCode } from '@anvaya/shared'
import { z } from 'zod'
import { schemasOf } from './openapi-schemas'
import type { Json } from './openapi-schemas'

const SESSION = 'session'
const ADMIN_SESSION = 'adminSession'
const PRIVATE_LINK = 'privateLink'
const INVITATION = 'invitation'
const NEEDS: Record<Endpoint['access']['who'], Json[]> = {
  anyone: [],
  link_holder: [{ [PRIVATE_LINK]: [] }],
  invitation_holder: [{ [INVITATION]: [] }],
  // Both are needed.
  invited_member: [{ [SESSION]: [], [INVITATION]: [] }],
  signed_in: [{ [SESSION]: [] }],
  child_view: [{ [SESSION]: [] }],
  member: [{ [SESSION]: [] }],
  admin: [{ [ADMIN_SESSION]: [] }],
  admin_to_be: [{ [SESSION]: [] }],
}

const MEANS = {
  200: 'Here it is.',
  201: 'Made.',
  202: 'Being made. Ask again later.',
  204: 'Done. There is nothing more to say.',
}

/** The contract as an OpenAPI document, for tools and teams that don't read TypeScript. */
export function openApi(): Json {
  const all = Object.entries<Endpoint>(contract)
  const named = Object.entries<unknown>(shared).filter((one): one is [string, z.ZodType] => one[1] instanceof z.ZodType)
  const { schemas, inputs, outputs } = schemasOf(named, all)

  const paths: Record<string, Json> = {}
  for (const [name, endpoint] of all) {
    const path = API_VERSION + endpoint.path.replaceAll(/:(\w+)/g, '{$1}')
    paths[path] = {
      ...paths[path],
      [endpoint.method.toLowerCase()]: {
        operationId: name,
        summary: endpoint.summary,
        tags: [endpoint.tag],
        security: NEEDS[endpoint.access.who],
        ...requestOf(endpoint, inputs.get(name) ?? {}),
        responses: { ...answersOf(endpoint, outputs.get(name) ?? {}), ...REFUSALS },
      },
    }
  }
  return {
    openapi: '3.1.1',
    info: {
      title: 'Anvaya',
      version: API_VERSION.replace('/v', '') + '.0.0',
      description: 'Made from the contract in shared/src with `npm run openapi`. How it behaves is in docs/API.md.',
    },
    servers: [{ url: '/api' }],
    tags: [...new Set(all.map(([, { tag }]) => tag))].toSorted().map((name) => ({ name })),
    paths,
    components: {
      schemas,
      responses: refusals(),
      securitySchemes: {
        [SESSION]: {
          type: 'apiKey',
          in: 'cookie',
          name: '__Host-session',
          description: 'Set by signing in. Anything but a GET also needs our own address as `Origin`.',
        },
        [ADMIN_SESSION]: {
          type: 'apiKey',
          in: 'cookie',
          name: '__Host-admin',
          description: 'Given to an admin after a fresh proof, for 15 minutes.',
        },
        [PRIVATE_LINK]: { type: 'apiKey', in: 'header', name: LINK_HEADER, description: 'From a private link.' },
        [INVITATION]: { type: 'apiKey', in: 'header', name: INVITATION_HEADER, description: 'From an invitation.' },
      },
    },
  }
}

/** What is in the address, then what follows "?" or is in the body. */
function requestOf({ method, path }: Endpoint, input: Json): Json {
  const properties = (input.properties ?? {}) as Record<string, Json>
  const needed = (input.required ?? []) as string[]
  const inPath = [...path.matchAll(/:(\w+)/g)].map(([, name = '']) => name)
  const others = Object.keys(properties).filter((name) => !inPath.includes(name))
  const inQuery = method === 'GET' ? others : []

  const parameters = [
    ...inPath.map((name) => ({ name, in: 'path', required: true, schema: properties[name] })),
    ...inQuery.map((name) => ({ name, in: 'query', required: needed.includes(name), schema: properties[name] })),
  ]
  const required = others.filter((name) => needed.includes(name))
  const schema = {
    type: 'object',
    properties: Object.fromEntries(others.map((name) => [name, properties[name]])),
    ...(required.length > 0 && { required }),
  }
  const hasBody = method !== 'GET' && others.length > 0
  return {
    ...(parameters.length > 0 && { parameters }),
    ...(hasBody && { requestBody: { required: required.length > 0, content: { 'application/json': { schema } } } }),
  }
}

function answersOf({ statuses, made }: Endpoint, schema: Json): Json {
  const where = { Location: { description: 'Where it is, relative to this address.', schema: { type: 'string' } } }
  const answers = statuses.map((status) => [
    status,
    {
      description: MEANS[status],
      ...(made && status !== 200 && { headers: where }),
      ...(status !== 204 && { content: { 'application/json': { schema } } }),
    },
  ])
  return Object.fromEntries(answers) as Json
}

/** Every code there is, under the status it comes with. */
const CODES = new Map<number, ErrorCode[]>()
for (const [code, status] of Object.entries(ERROR_STATUS) as [ErrorCode, number][]) {
  CODES.set(status, [...(CODES.get(status) ?? []), code])
}
const nameOf = (code: ErrorCode) => errorBody(code).title.replaceAll(' ', '')
const REFUSALS = Object.fromEntries(
  [...CODES].map(([status, [code]]) => [status, { $ref: `#/components/responses/${code ? nameOf(code) : ''}` }]),
)

function refusals(): Json {
  return Object.fromEntries(
    [...CODES].flatMap(([status, codes]) => {
      const [first] = codes
      if (!first) return []
      const { type, title } = errorBody(first)
      const properties = {
        type: { const: type },
        title: { const: title },
        status: { const: status },
        code: { type: 'string', enum: codes },
        ...(codes.includes('city_needed') && { people: PEOPLE }),
      }
      const schema = { type: 'object', properties, required: ['type', 'title', 'status', 'code'] }
      return [[nameOf(first), { description: title, content: { [ERROR_CONTENT_TYPE]: { schema } } }]]
    }),
  )
}

const PEOPLE = {
  type: 'array',
  items: { type: 'string', format: 'uuid' },
  description: 'Whose city is needed, for `city_needed`.',
}
