import type { Endpoint } from '@anvaya/shared'
import { z } from 'zod'

export type Json = Record<string, unknown>
type Kind = 'input' | 'output'
type Named = [string, z.ZodType][]

const REF = '#/components/schemas/'

export interface Schemas {
  /** By the names they have in the contract. */
  schemas: Record<string, Json>
  /** What goes into each request, by its name, and what comes out. */
  inputs: Map<string, Json>
  outputs: Map<string, Json>
}

/** Every shape as JSON Schema. What has a name is written once, and pointed to everywhere else. */
export function schemasOf(named: Named, endpoints: [string, Endpoint][]): Schemas {
  const sent = write('input', named, endpoints)
  const given = write('output', named, endpoints)
  for (const [name, shape] of Object.entries(sent.shapes)) {
    if (JSON.stringify(shape) === JSON.stringify(given.shapes[name])) continue
    throw new Error(`${name} isn't the same going in and coming out, so it can't be written once.`)
  }

  const used = pointedTo([...sent.requests.values(), ...given.requests.values()], given.shapes)
  const schemas = Object.fromEntries([...used].toSorted().map((name) => [name, given.shapes[name] ?? {}]))
  return { schemas, inputs: sent.requests, outputs: given.requests }
}

function write(kind: Kind, named: Named, endpoints: [string, Endpoint][]) {
  const registry = z.registry<{ id: string }>()
  const all = [...named, ...endpoints.map(([name, endpoint]) => [`${kind} of ${name}`, endpoint[kind]] as const)]
  for (const [id, schema] of all) if (!registry.has(schema)) registry.add(schema, { id })

  const written = z.toJSONSchema(registry, { io: kind, uri: (id) => REF + id }).schemas
  const shapes = Object.fromEntries(named.map(([name]) => [name, tidy(written[name] ?? {}) as Json]))
  const requests = endpoints.map(([name, endpoint]): [string, Json] => {
    const id = registry.get(endpoint[kind])?.id ?? ''
    return [name, id in shapes ? { $ref: REF + id } : (tidy(written[id] ?? {}) as Json)]
  })
  return { shapes, requests: new Map(requests) }
}

/**
 * Without what only says how it was made, and without "nothing else may be in it": new fields may be added to an
 * answer within a version, and a reader that refuses them would break.
 */
function tidy(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(tidy)
  if (typeof value !== 'object' || value === null) return value
  const kept = Object.entries(value).filter(([key, one]) => !isLeftOut(key, one))
  return Object.fromEntries(kept.map(([key, one]) => [key, tidy(one)]))
}

const isLeftOut = (key: string, value: unknown) =>
  key === '$schema' || key === '$id' || (key === 'additionalProperties' && value === false)

/** The names these point to, and those that they point to in turn. */
function pointedTo(from: Json[], shapes: Record<string, Json>): Set<string> {
  const found = new Set<string>()
  const look = (value: unknown) => {
    for (const [, name = ''] of JSON.stringify(value).matchAll(/"#\/components\/schemas\/([^"]+)"/g)) {
      if (found.has(name)) continue
      found.add(name)
      look(shapes[name] ?? {})
    }
  }
  look(from)
  return found
}
