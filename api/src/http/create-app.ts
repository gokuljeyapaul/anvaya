import { Hono } from 'hono'
import type { Handlers, Services } from './types'

export function createApp(_handlers: Handlers, _services: Services): Hono {
  return new Hono().get('/health', (c) => c.json({ ok: true }))
}
