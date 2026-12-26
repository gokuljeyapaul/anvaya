import { API_VERSION, LIVE } from '@anvaya/shared'
import type { Hono } from 'hono'
import { addressOf } from '../access/network'
import type { Lines } from '../core/changes'
import { AppError } from './app-error'
import { sessionTokenFrom } from './session'
import type { Services } from './types'

/**
 * The live line of an open screen. It isn't in the contract, because no question and no answer goes over it. Browsers let
 * any website open a WebSocket with a visitor's cookie, so here the origin is checked for a `GET` too.
 */
export function addLiveLine(
  app: Hono,
  lines: Lines,
  { webOrigin, identify }: Pick<Services, 'webOrigin' | 'identify'>,
) {
  async function whoAsks(request: Request) {
    const [caller, sessionToken] = [await identify(request), sessionTokenFrom(request)]
    if (caller.kind === 'child') throw new AppError('child_view_open')
    if (caller.kind !== 'member' || sessionToken === null) throw new AppError('sign_in_required')
    return { personId: caller.personId, sessionToken }
  }

  app.get(API_VERSION + LIVE.path, async (c) => {
    const request = c.req.raw
    if (c.req.header('origin') !== webOrigin) throw new AppError('wrong_origin')
    const { personId, sessionToken } = await whoAsks(request)
    if (!lines.areThere) throw new AppError('not_ready')
    if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') throw new AppError('invalid_request')
    const opened = await lines.open(request, { personId, sessionToken, address: addressOf(request) })
    if (typeof opened === 'string') throw new AppError(opened)
    // They may have signed out, or handed the phone to a child, while it was being opened.
    try {
      await whoAsks(request)
    } catch (error) {
      await lines.hangUp(personId, { session: sessionToken })
      throw error
    }
    return opened
  })
}
