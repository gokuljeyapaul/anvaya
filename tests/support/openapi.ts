import { existsSync } from 'node:fs'
import { contract } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { expect } from 'vitest'
import type { z } from 'zod'
import { V1 } from './api'

export type Json = Record<string, unknown>
interface Content {
  content?: Record<string, { schema: Json }>
}
export interface Parameter {
  name: string
  in: string
  required?: boolean
  schema: Json
}
export interface Operation {
  operationId: string
  summary?: string
  tags?: string[]
  parameters?: Parameter[]
  requestBody?: Content & { required?: boolean }
  responses: Record<string, Content & { description?: unknown; headers?: Record<string, Json> }>
  security?: Record<string, string[]>[]
}
export interface Document {
  openapi: string
  info: { title?: unknown; version?: unknown }
  servers?: { url: string }[]
  paths: Record<string, Record<string, Operation>>
  components?: { securitySchemes?: Record<string, Json>; [kind: string]: Record<string, Json> | undefined }
  security?: Record<string, string[]>[]
}

/** Not imported by its name in the usual way, so while it isn't there a test says so. */
export async function made(): Promise<Document> {
  const { href } = new URL('../../scripts/openapi.ts', import.meta.url)
  const isThere = existsSync(new URL(href))
  const module = (isThere ? await import(/* @vite-ignore */ href) : {}) as { openApi?: () => Document }
  expect(module.openApi, 'openApi() from scripts/openapi.ts').toBeTypeOf('function')
  return (module.openApi as () => Document)()
}

/** Every endpoint of the contract, with what of its input is in its address and what isn't. */
export const ENDPOINTS = Object.entries<Endpoint>(contract).map(([name, endpoint]) => {
  const inPath = [...endpoint.path.matchAll(/:(\w+)/g)].map(([, param = '']) => param)
  return {
    name,
    ...endpoint,
    address: V1 + endpoint.path.replaceAll(/:(\w+)/g, '{$1}'),
    inPath,
    others: Object.keys(endpoint.input.shape).filter((key) => !inPath.includes(key)),
    /** Whether the server refuses a request without it. */
    isNeeded: (key: string) => !(endpoint.input.shape[key] as z.ZodType).safeParse(undefined).success,
  }
})

/** What a `$ref` such as `#/components/schemas/Circle` points to, or undefined. */
export function pointedAt(document: Document, ref: string): unknown {
  if (!ref.startsWith('#/')) return undefined
  const steps = ref.slice(2).split('/')
  return steps
    .map((step) => decodeURIComponent(step).replaceAll('~1', '/').replaceAll('~0', '~'))
    .reduce<unknown>((at, step) => (isObject(at) && Object.hasOwn(at, step) ? (at as Json)[step] : undefined), document)
}

/** The same with everything it points to written out. */
export function writtenOut<T>(document: Document, part: T): T {
  if (Array.isArray(part)) return part.map((one: unknown) => writtenOut(document, one)) as T
  if (!isObject(part)) return part
  const { $ref, ...rest } = part as Json
  const found = typeof $ref === 'string' ? (pointedAt(document, $ref) as Json) : {}
  const entries = Object.entries({ ...found, ...rest })
  return Object.fromEntries(entries.map(([key, value]) => [key, writtenOut(document, value)])) as T
}

export interface Listed extends Operation {
  method: string
  address: string
}

/** Every operation, with everything written out. */
export function operationsIn(document: Document): Listed[] {
  return Object.entries(document.paths).flatMap(([address, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({
      ...writtenOut(document, operation),
      method: method.toUpperCase(),
      address,
    })),
  )
}

/** Every object anywhere inside, with the key it is under. */
export function objectsIn(part: unknown, under = ''): { under: string; one: Json }[] {
  if (typeof part !== 'object' || part === null) return []
  const inside = Object.entries(part).flatMap(([key, value]) => objectsIn(value, Array.isArray(part) ? under : key))
  return Array.isArray(part) ? inside : [{ under, one: part as Json }, ...inside]
}

export const schemaOf = (part: Content | undefined, type = 'application/json'): Json | undefined =>
  part?.content?.[type]?.schema
/** Of a refusal. */
export const problemOf = (part: Content | undefined) => schemaOf(part, 'application/problem+json')

const isObject = (part: unknown): part is object => typeof part === 'object' && part !== null
