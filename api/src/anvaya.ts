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
import type { AiPorts, DatabasePort, FilesPort, SignInPort } from './integrations/ports'

export interface Ports {
  database: DatabasePort
  signIn: SignInPort
  files: FilesPort
  ai: AiPorts
}

export interface Settings {
  webOrigin: string
  report: (error: unknown) => void
  dailyLimitPaise: number
  /** Lets work go on after the answer has been sent. */
  background: (work: Promise<void>) => void
}

export interface Anvaya {
  app: Hono
  /** Retries and catches up. Called every few minutes. */
  tick: () => Promise<void>
}

/** Puts Anvaya together. The only place where modules meet the outside world. */
export function createAnvaya({ database, signIn, files }: Ports, settings: Settings): Anvaya {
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

  const app = createApp(createHandlers({ identity, circles, stories }), {
    ...settings,
    can: createCan(database),
    identify,
  })
  return { app, tick: () => Promise.resolve() }
}
