import type { Hono } from 'hono'
import { createCan } from './access/can'
import type { Caller } from './access/can'
import { CORE_MAX, PEOPLE_MAX } from './circle-limits'
import { DAYS_MAX, KM_A_DAY } from './letter-times'
import { PICTURE_MAX_MB, VIDEO_MAX_MB, VOICE_MAX_MB } from './media-limits'
import {
  closeCircle,
  createCircles,
  createClosing,
  createInvitations,
  createProfiles,
  forgetUnneeded,
} from './core/circles'
import { createHousekeeping, createWipe } from './core/housekeeping'
import type { CleanUp, Keep } from './core/housekeeping'
import { createLetters } from './core/letters'
import { createMedia } from './core/media'
import { setConsent } from './core/consent'
import { createMemories } from './core/memories'
import { createMessages } from './core/messages'
import { createPosts } from './core/posts'
import { createReadings, forgetWhatAiMadeOf } from './core/readings'
import { createStories } from './core/stories'
import { createShelf } from './core/tales'
import type { TaleOnShelf } from './core/tales'
import { createTheatre } from './core/theatre'
import { createTimelines } from './core/timelines'
import { createTrash } from './core/trash'
import { createVoices } from './core/voices'
import { createWords } from './core/words'
import { createEvents, isUnderWay, saveEvent } from './events'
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
  /** The biggest file of each kind, in MB. A handwritten page counts as a picture. */
  mediaPictureMaxMb?: number
  mediaVoiceMaxMb?: number
  mediaVideoMaxMb?: number
  /** How far a letter by post gets in a day, and how many days it takes at most. */
  letterKmADay?: number
  letterDaysMax?: number
  /** What stands on our shelf, to be read aloud. Our own tales unless a test brings others. */
  tales?: TaleOnShelf[]
  /** For how many days things are kept, or `never` cleared. Each has a length of its own to start with. */
  keep?: Partial<Keep>
  /** Lets work go on after the answer has been sent. */
  background: (work: Promise<void>) => void
  /** What time it is. Everything about letters asks this. */
  now?: () => Date
}

export interface Anvaya {
  app: Hono
  /** Retries and catches up. Called every few minutes. */
  tick: () => Promise<void>
  /** Clears what is no longer needed, or only says what would go. Never part of `tick`: a nightly run calls it. */
  cleanUp: (input: { confirm: boolean; batch?: number }) => Promise<CleanUp>
  /** Removes everybody and everything. Needs the exact name of this app. */
  wipe: (input: { appName: string }) => Promise<void>
}

/** Puts Anvaya together. The only place where modules meet the outside world. */
export function createAnvaya({ database, signIn, files, ai, email }: Ports, settings: Settings): Anvaya {
  const now = settings.now ?? (() => new Date())
  const isClosing = (loginId: string) => isUnderWay(database, 'account_closed', loginId)
  const identity = createIdentity({ ...settings, signIn, db: database, isClosing })
  const limits = { people: settings.circlePeopleMax ?? PEOPLE_MAX, core: settings.circleCoreMax ?? CORE_MAX }
  const trash = createTrash({ ...settings, db: database, files })
  const circles = createCircles({ ...settings, db: database, limits, trash, now })
  const messages = createMessages({ ...settings, db: database, email, signIn })
  const invitations = createInvitations({ ...settings, db: database, signIn, messages, limits, isClosing })
  const shelf = createShelf(settings.tales)
  const jobs = createJobs({ ...settings, db: database, files, ai, trash, tales: shelf })
  const media = createMedia({
    ...settings,
    db: database,
    files,
    trash,
    limits: {
      picture: settings.mediaPictureMaxMb ?? PICTURE_MAX_MB,
      voice: settings.mediaVoiceMaxMb ?? VOICE_MAX_MB,
      video: settings.mediaVideoMaxMb ?? VIDEO_MAX_MB,
    },
    noteArrival: (tx, mediaId) => saveEvent(tx, 'media_arrived', mediaId),
    wake,
  })
  const letters = createLetters({
    db: database,
    now,
    media,
    messages,
    times: { kmADay: settings.letterKmADay ?? KM_A_DAY, daysMax: settings.letterDaysMax ?? DAYS_MAX },
    noteLanded: (tx, deliveryId) => saveEvent(tx, 'letter_landed', deliveryId),
    forgetUnneeded: (tx, personIds) => forgetUnneeded(tx, trash, personIds),
    wake,
  })
  const events = createEvents({
    ...settings,
    db: database,
    handlers: {
      media_arrived: media.look,
      account_closed: (loginId) => identity.forgetLogin(loginId),
      letter_landed: (deliveryId) => letters.tell(deliveryId),
    },
  })
  /** Events come first, because a job may need what they make. */
  async function work(): Promise<void> {
    await letters.noteLandings().catch(settings.report)
    await events.tick()
    await jobs.tick()
  }
  function wake(): void {
    settings.background(work())
  }
  const profiles = createProfiles(database, media)
  const stories = createStories({
    ...settings,
    db: database,
    files,
    jobs,
    media,
    wake,
    messages,
    trash,
    forgetUnneeded: (tx, personIds) => forgetUnneeded(tx, trash, personIds),
  })
  const closing = createClosing({
    ...settings,
    db: database,
    jobs,
    trash,
    now,
    noteClosed: (tx, loginId) => saveEvent(tx, 'account_closed', loginId),
    wake,
  })

  /** A private link always wins over a session, so opening one never acts as whoever is signed in. */
  const identify = async (request: Request): Promise<Caller> => {
    const linkToken = linkTokenFrom(request)
    if (linkToken === null) return identity.identify(sessionTokenFrom(request))
    const holder = await stories.openLink(linkToken)
    if (!holder) throw new AppError('link_unusable')
    return holder
  }

  const posts = createPosts({ db: database, media })
  const memories = createMemories({ db: database, media, now })
  const timelines = createTimelines(database, now)
  const words = createWords(database, jobs)
  const theatre = createTheatre(database, jobs)
  const voices = createVoices({ ...settings, db: database, media, trash })
  const readings = createReadings({ ...settings, db: database, files, shelf, trash, wake })
  const consent: Modules['consent'] = async (personId, choice) => {
    await database.transaction((tx) => setConsent(tx, personId, choice, () => forgetWhatAiMadeOf(tx, trash, personId)))
    settings.background(trash.empty())
  }
  const app = createApp(
    createHandlers({
      identity,
      profiles,
      circles,
      closing,
      invitations,
      letters,
      media,
      memories,
      posts,
      timelines,
      readings,
      stories,
      words,
      theatre,
      voices,
      consent,
    }),
    {
      ...settings,
      can: createCan(database, now),
      identify,
    },
  )
  addCallbacks(app, ai.speech, jobs)
  const tick = async () => {
    await work()
    await media.clearLateUploads().catch(settings.report)
    await trash.empty()
  }
  const housekeeping = createHousekeeping({
    ...settings,
    db: database,
    files,
    trash,
    media,
    closeCircle: (tx, circleId) => closeCircle(tx, circleId, { jobs, trash, now }),
  })
  return {
    app,
    tick,
    cleanUp: (input) => housekeeping.cleanUp(input),
    wipe: createWipe({ db: database, files, signIn }),
  }
}
