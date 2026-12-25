import type { Hono } from 'hono'
import { createCan } from './access/can'
import type { Caller } from './access/can'
import { CORE_MAX, PEOPLE_MAX } from './circle-limits'
import { createCircles, createInvitations, createProfiles } from './core/circles'
import { setConsent } from './core/consent'
import { createMessages } from './core/messages'
import { createStories } from './core/stories'
import { createTheatre } from './core/theatre'
import { createTrash } from './core/trash'
import { createWords } from './core/words'
import { AppError } from './http/app-error'
import { createApp } from './http/create-app'
import { addCallbacks } from './http/callbacks'
import { createHandlers } from './http/handlers'
import type { Modules } from './http/handlers'
import { linkTokenFrom, sessionTokenFrom } from './http/session'
import { createIdentity } from './identity'
import { createJobs } from './jobs'
import type { AiPorts, DatabasePort, EmailPort, FilesPort, SignInPort } from './integrations/ports'

export interface Ports {
  database: DatabasePort
  signIn: SignInPort
  files: FilesPort
  ai: AiPorts
  email: EmailPort
}

export interface Settings {
  webOrigin: string
  report: (error: unknown) => void
  dailyLimitPaise: number
  /** How many people a circle holds, and how many of them can be core members. */
  circlePeopleMax?: number
  circleCoreMax?: number
  /** Lets work go on after the answer has been sent. */
  background: (work: Promise<void>) => void
}

export interface Anvaya {
  app: Hono
  /** Retries and catches up. Called every few minutes. */
  tick: () => Promise<void>
}

/** Puts Anvaya together. The only place where modules meet the outside world. */
export function createAnvaya({ database, signIn, files, ai, email }: Ports, settings: Settings): Anvaya {
  const identity = createIdentity({ ...settings, signIn, db: database })
  const limits = { people: settings.circlePeopleMax ?? PEOPLE_MAX, core: settings.circleCoreMax ?? CORE_MAX }
  const circles = createCircles(database, limits)
  const profiles = createProfiles(database)
  const messages = createMessages({ ...settings, db: database, email, signIn })
  const invitations = createInvitations({ ...settings, db: database, signIn, messages, limits })
  const trash = createTrash({ ...settings, db: database, files })
  const jobs = createJobs({ ...settings, db: database, files, ai, trash })
  const stories = createStories({ ...settings, db: database, files, jobs, messages, trash })

  /** A private link always wins over a session, so opening one never acts as whoever is signed in. */
  const identify = async (request: Request): Promise<Caller> => {
    const linkToken = linkTokenFrom(request)
    if (linkToken === null) return identity.identify(sessionTokenFrom(request))
    const holder = await stories.openLink(linkToken)
    if (!holder) throw new AppError('link_unusable')
    return holder
  }

  const words = createWords(database, jobs)
  const theatre = createTheatre(database, jobs)
  const consent: Modules['consent'] = (personId, choice) => setConsent(database, personId, choice)
  const app = createApp(
    createHandlers({ identity, profiles, circles, invitations, stories, words, theatre, consent }),
    {
      ...settings,
      can: createCan(database),
      identify,
    },
  )
  addCallbacks(app, ai.speech, jobs)
  const tick = async () => {
    await jobs.tick()
    await trash.empty()
  }
  return { app, tick }
}
