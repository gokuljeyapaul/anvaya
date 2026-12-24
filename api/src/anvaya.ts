import type { Hono } from 'hono'
import { can } from './access/can'
import { createApp } from './http/create-app'
import type { DatabasePort, SignInPort } from './integrations/ports'

export interface Ports {
  database: DatabasePort
  signIn: SignInPort
}

export interface Settings {
  webOrigin: string
  report: (error: unknown) => void
}

/** Puts Anvaya together. The only place where modules meet the outside world. */
export function createAnvaya(_ports: Ports, settings: Settings): Hono {
  return createApp({}, { ...settings, can, identify: () => Promise.resolve({ kind: 'stranger' }) })
}
