import { contract } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { REQUESTS, statusesOf } from '../support/requests'

const all = Object.entries<Endpoint & { statuses?: readonly number[] }>(contract)
const inPath = (path: string) => [...path.matchAll(/:(\w+)/g)].map(([, param = '']) => param)
const segmentsOf = (path: string) => path.split('/').slice(1)
type Schema = Record<string, unknown>
/** `shared` may have its own copy of zod, which is a type of its own. */
const schemaOf = (type: unknown, io: 'input' | 'output') => z.toJSONSchema(type as z.ZodType, { io }) as Schema
/** Every named field at any depth, as [name, schema]. */
const fieldsIn = (part: unknown): [string, Schema][] => {
  if (typeof part !== 'object' || part === null) return []
  const { properties = {} } = part as { properties?: Record<string, Schema> }
  return [...Object.entries(properties), ...Object.values(part).flatMap(fieldsIn)]
}

describe('version 1', () => {
  it('has these requests, at these addresses', () => {
    const now = all.map(([name, { method, path }]) => `${name}: ${method} ${path}`)
    expect(now.toSorted()).toEqual(
      Object.entries(REQUESTS)
        .map(([name, { asks }]) => `${name}: ${asks}`)
        .toSorted(),
    )
  })

  it('says for each how it can go well', () => {
    const now = all.map(([name, { statuses }]) => [name, statuses.toSorted((a, b) => a - b)])
    expect(Object.fromEntries(now)).toEqual(
      Object.fromEntries(Object.entries(REQUESTS).map(([name, one]) => [name, statusesOf(one)])),
    )
  })
})

/** What there is only one of. Anything else in an address is more than one. */
const ONE_OF_A_KIND = new Set(
  `me news question answer voice timeline invitation membership copy link recording show relationship
   speaker-confirmation password current passkey completion closure ways-in helper
    agreement tag admin decision gathering hint handover seen`.split(/\s+/),
)
const VERBS = new Set(
  `see get read list find fetch create add make new build update change set edit save delete remove destroy
   finish start stop begin end accept decline refuse join leave send ask reply share unshare keep lend take play open
   close cancel confirm sign login logout register invite request reset upload download direct mark hear do run`.split(
    /\s+/,
  ),
)

describe('every request, now and later', () => {
  it('has an address of lower-case words, and no verbs', () => {
    const odd = all.filter(([, { path }]) =>
      segmentsOf(path).some((one) =>
        one.startsWith(':')
          ? !/^:[a-z][a-zA-Z]*$/.test(one)
          : !/^[a-z]+(-[a-z]+)*$/.test(one) || one.split('-').some((word) => VERBS.has(word)),
      ),
    )
    expect(odd.map(([, { path }]) => path)).toEqual([])
  })

  it('names many things in the plural, and single ones only when there is just one', () => {
    const isMany = (word: string) => word.endsWith('s') || ['media', 'children'].includes(word)
    const odd = all.flatMap(([, { path }]) => {
      const segments = segmentsOf(path)
      return segments.filter((one, at) => {
        if (one.startsWith(':')) return false
        const isBeforeOne = segments[at + 1]?.startsWith(':') === true
        return isBeforeOne ? !isMany(one) : !isMany(one) && !ONE_OF_A_KIND.has(one)
      })
    })
    expect(odd).toEqual([])
  })

  it('sends nothing with a DELETE but its address, as servers on the way may drop the rest', () => {
    const more = all.filter(
      ([, { method, path, input }]) =>
        method === 'DELETE' && Object.keys(input.shape).some((key) => !inPath(path).includes(key)),
    )
    expect(more.map(([name]) => name)).toEqual([])
  })

  it('goes well only in ways that suit what it is', () => {
    const SUITS = { GET: [200], PUT: [200, 202, 204], PATCH: [200], DELETE: [204], POST: [200, 201, 202, 204] }
    const odd = all.filter(([, { method, statuses, output }]) => {
      const saysNothing = output instanceof z.ZodObject && Object.keys(output.shape).join() === 'done'
      return (
        statuses.some((one) => !SUITS[method].includes(one)) ||
        // 204 has no body, so nothing may be lost by it, and an answer never comes both ways.
        statuses.some((one) => (one === 204) !== saysNothing)
      )
    })
    expect(odd.map(([name]) => name)).toEqual([])
  })

  /** Each belongs to the one thing that is asked for. */
  const PARTS = [
    'seeCase.closures',
    'seeCase.reasons',
    'seeChanges.gone',
    'seeChildPhones.openOn',
    'seeChildStory.scenes',
    'seeCircle.members',
    'seeGathering.ledTo',
    'seeGathering.threads',
    'seeGathering.waitingFor',
    'seeLetter.circles',
    'seeLetter.deliveries',
    'seeLetter.media',
    'seeLetterDraft.doubtful',
    'seeLetterDraft.media',
    'seeMemory.circles',
    'seeMemory.things',
    'seeMemory.waits',
    'seeMemorySharing.people',
    'seePost.circles',
    'seePost.media',
    'seePost.waits',
    'seePostSharing.people',
    'seeShow.scenes',
    'seeThread.turns',
    'seeWaysIn.passkeys',
  ]

  /** Each has a few at most, or is filled by hand. What isn't given still has to be said by `next`. */
  const SHORT = new Set([
    'seeChildCircles',
    'seeCircleChildren',
    'seeParentRequests',
    'seeParents',
    'ourWords',
    'seeBlocked',
    'seeChildStories',
    'seeChildren',
    'seeCircles',
    'seeConsents',
    'seeEnvelopes',
    'seeInvitations',
    'seeMembers',
    'seeShelf',
    'seeTales',
    'seeVoices',
  ])

  it('gives every list as items and what comes next, and one that can grow in pages', () => {
    const odd = all
      .filter(([, { method }]) => method === 'GET')
      .flatMap(([name, { input, output }]) => {
        const { properties = {} } = schemaOf(output, 'output') as { properties?: Record<string, Schema> }
        const isPaged = SHORT.has(name) || ['before', 'limit'].every((key) => key in input.shape)
        const isPage = isPaged && 'next' in properties
        const isList = (one: Schema) => [one, ...((one.anyOf ?? []) as Schema[])].some(({ type }) => type === 'array')
        const lists = Object.entries(properties).filter(([, one]) => isList(one))
        return lists.filter(([key]) => !(key === 'items' && isPage)).map(([key]) => `${name}.${key}`)
      })
    expect(odd.toSorted()).toEqual(PARTS)
  })

  const fields = all.flatMap(([name, { input, output }]) =>
    [...fieldsIn(schemaOf(input, 'input')), ...fieldsIn(schemaOf(output, 'output'))].map(
      ([field, schema]) => [`${name}: ${field}`, field, schema] as const,
    ),
  )

  it('names everything in camelCase', () => {
    expect(fields.length).toBeGreaterThan(100)
    expect(fields.filter(([, field]) => !/^[a-z][a-zA-Z0-9]*$/.test(field)).map(([where]) => where)).toEqual([])
  })

  it('says a moment in ISO 8601, in UTC', () => {
    const moments = fields.filter(([, field]) => /At$|^at$/.test(field))
    expect(moments.length).toBeGreaterThan(5)
    const odd = moments.filter(([, , schema]) => {
      const [moment = schema] = ((schema.anyOf ?? []) as Schema[]).filter(({ type }) => type !== 'null')
      const takes = (text: string) => new RegExp(String(moment.pattern), 'u').test(text)
      return moment.format !== 'date-time' || !takes('2026-12-30T09:00:00Z') || takes('2026-12-30T09:00:00+05:30')
    })
    expect(odd.map(([where]) => where)).toEqual([])
  })
})
