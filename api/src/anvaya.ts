import type { PersonId, TurnId } from '@anvaya/shared'
import type { Hono } from 'hono'
import { createCan } from './access/can'
import { createCounting } from './access/counting'
import { createGuessing } from './access/guessing'
import { createNewAccounts } from './access/new-accounts'
import type { NewAccountsMax } from './access/new-accounts'
import { CORE_MAX, PEOPLE_MAX } from './circle-limits'
import { DAYS_MAX, KM_A_DAY } from './letter-times'
import { DAILY_FILES_MAX, DAILY_MB_MAX, PICTURE_MAX_MB, TOTAL_MB_MAX, VIDEO_MAX_MB, VOICE_MAX_MB } from './media-limits'
import { createChildren } from './core/children'
import {
  closeCircle,
  createCircles,
  createClosing,
  createInvitations,
  createProfiles,
  forgetUnneeded,
} from './core/circles'
import { createHelper, forgetConversationsOf } from './core/helper'
import { createHousekeeping, createWipe } from './core/housekeeping'
import type { CleanUp, Keep } from './core/housekeeping'
import { createLetters } from './core/letters'
import { createMedia } from './core/media'
import { readConsents, setConsent } from './core/consent'
import { createMemories } from './core/memories'
import { createMessages } from './core/messages'
import { createPasskeys } from './core/passkeys'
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
import type { EventKind } from './events'
import { createApp } from './http/create-app'
import { addCallbacks } from './http/callbacks'
import { createHandlers } from './http/handlers'
import type { Modules } from './http/handlers'
import { createIdentify } from './http/identify'
import { createTakeOver } from './http/take-over'
import { createIdentity } from './identity'
import { createJobs, DAILY_SHARE_PAISE } from './jobs'
import { createPasskeyCheck } from './integrations/passkeys'
import { passkeySiteOf } from './passkey-settings'
import type { AiPorts, DatabasePort, EmailPort, FilesPort, SignInPort } from './integrations/ports'

export interface Ports {
  database: DatabasePort
  signIn: SignInPort
  files: FilesPort
  ai: AiPorts
  /** Null when nobody sends any. */
  email: EmailPort | null
}

export interface Settings extends NewAccountsMax {
  webOrigin: string
  report: (error: unknown) => void
  /** What links and the counting of guesses are made with: 32 random bytes or more, in base64. */
  linkSecret: string
  dailyLimitPaise: number
  /** How much of it one person may use. */
  dailySharePaise?: number
  /** The site that passkeys belong to, and who may use them. Our own website, when nothing is said. */
  passkeySiteId?: string
  passkeyOrigins?: string[]
  /** How many people a circle holds, and how many of them can be core members. */
  circlePeopleMax?: number
  circleCoreMax?: number
  /** How many things one person can say to the voice helper in a day. */
  helperDailyMax?: number
  /** The biggest file of each kind, in MB. A handwritten page counts as a picture. */
  mediaPictureMaxMb?: number
  mediaVoiceMaxMb?: number
  mediaVideoMaxMb?: number
  /** How many files and MB one person may send in a day, and how many MB they may keep. */
  mediaDailyFilesMax?: number
  mediaDailyMbMax?: number
  mediaTotalMbMax?: number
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
  const identity = createIdentity({ ...settings, signIn, db: database, sendsEmail: email !== null })
  const limits = { people: settings.circlePeopleMax ?? PEOPLE_MAX, core: settings.circleCoreMax ?? CORE_MAX }
  const trash = createTrash({ ...settings, db: database, files })
  const counting = createCounting({ db: database, linkSecret: settings.linkSecret })
  const guessing = createGuessing(counting)
  const newAccounts = createNewAccounts(counting, settings)
  const circles = createCircles({ ...settings, db: database, limits, trash, now })
  /** While nobody sends email, nothing waits for the day somebody does. */
  const noteForEmail = async (tx: DatabasePort, kind: EventKind, thingId: string) => {
    if (email !== null) await saveEvent(tx, kind, thingId)
  }
  const messages = createMessages({ ...settings, db: database, email, signIn })
  const invitations = createInvitations({
    ...settings,
    db: database,
    signIn,
    messages,
    limits,
    newAccounts,
    trash,
    isClosing,
    noteInvited: (tx, invitationId) => noteForEmail(tx, 'invited', invitationId),
    wake,
  })
  const passkeys = createPasskeys({
    db: database,
    signIn,
    guessing,
    newAccounts,
    invitations,
    enterAs: (loginId) => identity.enterAs(loginId),
    passkeys: createPasskeyCheck(passkeySiteOf(settings)),
  })
  const shelf = createShelf(settings.tales)
  const jobs = createJobs({
    ...settings,
    dailySharePaise: settings.dailySharePaise ?? DAILY_SHARE_PAISE,
    db: database,
    files,
    ai,
    trash,
    tales: shelf,
  })
  const media = createMedia({
    ...settings,
    db: database,
    files,
    trash,
    now,
    limits: {
      picture: settings.mediaPictureMaxMb ?? PICTURE_MAX_MB,
      voice: settings.mediaVoiceMaxMb ?? VOICE_MAX_MB,
      video: settings.mediaVideoMaxMb ?? VIDEO_MAX_MB,
      dailyFiles: settings.mediaDailyFilesMax ?? DAILY_FILES_MAX,
      dailyMb: settings.mediaDailyMbMax ?? DAILY_MB_MAX,
      totalMb: settings.mediaTotalMbMax ?? TOTAL_MB_MAX,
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
    noteLanded: (tx, deliveryId) => noteForEmail(tx, 'letter_landed', deliveryId),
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
      invited: (invitationId) => invitations.tell(invitationId),
      something_left: (turnId) => messages.somethingLeft(turnId as TurnId),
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
    noteLeft: async (tx, turnId) => {
      if (await messages.hasSomebodyToTell(tx, turnId)) await noteForEmail(tx, 'something_left', turnId)
    },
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

  const posts = createPosts({ db: database, media })
  const memories = createMemories({ db: database, media, now })
  const timelines = createTimelines(database, now)
  const words = createWords(database, jobs)
  const theatre = createTheatre(database, jobs)
  const children = createChildren({ ...settings, db: database, jobs, theatre, stories, waysIn: passkeys.waysIn })
  const voices = createVoices({ ...settings, db: database, media, trash })
  const readings = createReadings({ ...settings, db: database, files, shelf, trash, wake })
  const whatAiMadeOf = (tx: DatabasePort, personId: PersonId) => ({
    forget: async () => {
      await forgetConversationsOf(tx, personId)
      await forgetWhatAiMadeOf(tx, trash, personId)
    },
    makeAgain: () => jobs.beginAgain(tx, personId),
  })
  const consent: Modules['consent'] = {
    see: (personId) => readConsents(database, personId),
    choose: async (personId, choice) => {
      await database.transaction((tx) =>
        setConsent(tx, personId, choice, choice.kind === 'ai_processing' ? whatAiMadeOf(tx, personId) : undefined),
      )
      settings.background(trash.empty())
      wake()
    },
  }
  const can = createCan(database, now)
  const helper = createHelper({ ...settings, db: database, can, aiFor: jobs.helperFor, media, letters, stories, now })
  const app = createApp(
    createHandlers({
      identity,
      children,
      profiles,
      circles,
      closing,
      guessing,
      newAccounts,
      helper,
      invitations,
      letters,
      media,
      memories,
      passkeys,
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
      checkDatabase: () => database.query('select 1'),
      can,
      identify: createIdentify({ identity, stories, guessing }),
      takeOver: createTakeOver({ identity, view: children.view }),
    },
  )
  addCallbacks(app, ai.speech, jobs)
  const tick = async () => {
    await work()
    await media.clearLateUploads().catch(settings.report)
    await helper.clearEnded().catch(settings.report)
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
