import type { Hono } from 'hono'
import { createCan } from './access/can'
import { createCircles } from './core/circles'
import { createApp } from './http/create-app'
import { createHandlers } from './http/handlers'
import { sessionTokenFrom } from './http/session'
import { createIdentity } from './identity'
import type { DatabasePort, FilesPort, SignInPort } from './integrations/ports'

export interface Ports {
  database: DatabasePort
  signIn: SignInPort
  files: FilesPort
}

export interface Settings {
  webOrigin: string
  report: (error: unknown) => void
}

/** Puts Anvaya together. The only place where modules meet the outside world. */
export function createAnvaya({ database, signIn }: Ports, settings: Settings): Hono {
  const identity = createIdentity(signIn, database)
  return createApp(createHandlers({ identity, circles: createCircles(database) }), {
    ...settings,
    can: createCan(database),
    identify: (request) => identity.identify(sessionTokenFrom(request)),
  })
}
