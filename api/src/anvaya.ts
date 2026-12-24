import type { Hono } from 'hono'
import { createCan } from './access/can'
import type { Caller } from './access/can'
import { createCircles } from './core/circles'
import { createStories } from './core/stories'
import { AppError } from './http/app-error'
import { createApp } from './http/create-app'
import { createHandlers } from './http/handlers'
import { linkTokenFrom, sessionTokenFrom } from './http/session'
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
export function createAnvaya({ database, signIn, files }: Ports, settings: Settings): Hono {
  const identity = createIdentity(signIn, database)
  const circles = createCircles(database)
  const stories = createStories({ db: database, files, webOrigin: settings.webOrigin })

  /** A private link always wins over a session, so opening one never acts as whoever is signed in. */
  const identify = async (request: Request): Promise<Caller> => {
    const linkToken = linkTokenFrom(request)
    if (linkToken === null) return identity.identify(sessionTokenFrom(request))
    const holder = await stories.openLink(linkToken)
    if (!holder) throw new AppError('link_unusable')
    return holder
  }

  return createApp(createHandlers({ identity, circles, stories }), {
    ...settings,
    can: createCan(database),
    identify,
  })
}
