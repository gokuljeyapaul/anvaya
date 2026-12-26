import { contract } from '@anvaya/shared'
import type { Endpoint, EndpointName, ErrorCode, Output, RequestInput } from '@anvaya/shared'
import { expect } from 'vitest'
import type { Call, Result } from '../../../web/src/api/client'
import { holding, linkTokenIn, openBrowser } from '../../support/browser'
import { expectSound } from './answers'
import { noteRefused, noteWorked } from './covered'
import type { Place } from './place'

/** Nothing to say for a request that takes nothing. */
type None = [input?: Record<string, never>]
type Asks<K extends EndpointName> =
  RequestInput<K> extends Record<string, never>
    ? None
    : object extends RequestInput<K>
      ? [input?: RequestInput<K>]
      : [input: RequestInput<K>]

export interface Phone {
  /** Whose it is, for when something goes wrong. */
  of: string
  /** Does what has to work, and gives back the answer. */
  does: <K extends EndpointName>(name: K, ...input: Asks<K>) => Promise<Output<K>>
  /** Tries what has to be refused. Without a reason, it has to be as if the thing weren't there. */
  cannot: <K extends EndpointName>(name: K, input: RequestInput<K>, why?: ErrorCode) => Promise<void>
  /** Tries what may go either way. */
  tries: Call
  /** The same phone, with an invitation open. */
  with: (invitation: string) => Phone
  /** Every cookie, as a thief might copy them. */
  cookies: () => string
}

interface About {
  of: string
  /** The internet connection. */
  home: string
  /** The private link that was opened on it. */
  link?: string | undefined
}

/** The real web client, with its own cookies. Every answer it gets is held against what docs/API.md promises. */
export function phoneAt(place: Place, { of, home, link }: About): Phone {
  let asking: Endpoint | undefined
  const { call, cookies } = openBrowser({
    linkUrl: link,
    origin: place.origin,
    send: async (request) => {
      const endpoint = asking
      const answer = await place.ask(request, home)
      if (endpoint) await expectSound(endpoint, request.url, answer.clone())
      return answer
    },
  })
  const withCall = (call: Call): Phone => {
    const tries: Call = async (name, input) => {
      // The request is made before anybody waits, so no other can come between.
      asking = contract[name]
      const result = await call(name, input)
      note(name, input, result)
      return result
    }
    return {
      of,
      tries,
      cookies,
      does: async (name, ...[input = {}]) => {
        const result = await tries(name, input as RequestInput<typeof name>)
        if (!result.ok) throw new Error(`${of} should be able to ${name}, but got ${result.error}`)
        return result.data
      },
      cannot: async (name, input, why = 'not_found') => {
        const result = await tries(name, input)
        expect(result.ok ? 'it worked' : result.error, `${of} should not be able to ${name}`).toBe(why)
      },
      with: (invitation) => withCall(holding(call, linkTokenIn(invitation))),
    }
  }
  return withCall(call)
}

function note(name: EndpointName, input: object, result: Result<unknown>): void {
  if (result.ok) noteWorked(name, { input, answer: result.data })
  else if (result.error !== 'offline') noteRefused(name, input, result.error)
}
