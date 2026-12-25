import type { TurnId } from '@anvaya/shared'
import type { Hono } from 'hono'
import { createCan } from './access/can'
import { createCounting } from './access/counting'
import { createGuessing } from './access/guessing'
import { createKnownPhones } from './access/known-phones'
import { createNewAccounts } from './access/new-accounts'
import type { NewAccountsMax } from './access/new-accounts'
import { CORE_MAX, PEOPLE_MAX } from './circle-limits'
import { DAYS_MAX, KM_A_DAY } from './letter-times'
import { PICTURE_MAX_MB, VIDEO_MAX_MB, VOICE_MAX_MB } from './media-limits'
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
import { createMedia, dropMedia } from './core/media'
import { readConsents, setConsent } from './core/consent'
import { createMemories } from './core/memories'
import { createMessages } from './core/messages'
import { createPasskeys } from './core/passkeys'
import { createPosts } from './core/posts'
import { createReadings, forgetWhatAiMadeOf } from './core/readings'
import { createSafety } from './core/safety'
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
import { createJobs } from './jobs'
import { createPasskeyCheck } from './integrations/passkeys'
import { passkeySiteOf } from './passkey-settings'
import type { CopiesPort } from './integrations/copies-port'
import type { SafetyPort } from './integrations/safety-port'
import { SAFETY_DAILY_PAISE, SAFETY_PERSON_DAILY_PAISE, SAFETY_WAIT_MS } from './safety-settings'
import type { AiPorts, DatabasePort, EmailPort, FilesPort, SignInPort } from './integrations/ports'

export interface Ports {
  database: DatabasePort
  signIn: SignInPort
  files: FilesPort
  ai: AiPorts
  /** Looks at whatever others may see, before they do. */
  safety: SafetyPort
  /** Smaller pictures and stills of films, for that look. */
  copies: CopiesPort
  /** Null when nobody sends any. */
  email: EmailPort | null
}

export interface Settings extends NewAccountsMax {
  webOrigin: string
  report: (error: unknown) => void
  /** What links and the counting of guesses are made with: 32 random bytes or more, in base64. */
  linkSecret: string
  dailyLimitPaise: number
  /** What looking at what is shared may cost in a day, for everybody and for one person. Apart from `dailyLimitPaise`. */
  safetyDailyLimitPaise?: number
  safetyPersonDailyPaise?: number
  /** How long an answer waits for that look before it says that something is still being checked. */
  safetyWaitMs?: number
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
export function createAnvaya({ database, signIn, files, ai, email, ...forSafety }: Ports, settings: Settings): Anvaya {
  const now = settings.now ?? (() => new Date())
  const isClosing = (loginId: string) => isUnderWay(database, 'account_closed', loginId)
  const limits = { people: settings.circlePeopleMax ?? PEOPLE_MAX, core: settings.circleCoreMax ?? CORE_MAX }
  const trash = createTrash({ ...settings, db: database, files })
  const counting = createCounting({ db: database, linkSecret: settings.linkSecret })
  const guessing = createGuessing(counting)
  const newAccounts = createNewAccounts(counting, settings)
  const phones = createKnownPhones({ ...settings, db: database })
  /** While nobody sends email, nothing waits for the day somebody does. */
  const noteForEmail = async (tx: DatabasePort, kind: EventKind, thingId: string) => {
    if (email !== null) await saveEvent(tx, kind, thingId)
  }
  const messages = createMessages({ ...settings, db: database, email, signIn })
  const can = createCan(database, now)
  const safety = createSafety({
    ...settings,
    ...forSafety,
    safetyDailyLimitPaise: settings.safetyDailyLimitPaise ?? SAFETY_DAILY_PAISE,
    safetyPersonDailyPaise: settings.safetyPersonDailyPaise ?? SAFETY_PERSON_DAILY_PAISE,
    safetyWaitMs: settings.safetyWaitMs ?? SAFETY_WAIT_MS,
    db: database,
    files,
    counting,
    can,
    now,
    cleanFiles: () => events.tick(),
    wake,
    beginJobs: (tx, turnId) => jobs.begin(tx, turnId),
    noteLeft: async (tx, turnId) => {
      if (await messages.hasSomebodyToTell(tx, turnId)) await noteForEmail(tx, 'something_left', turnId)
    },
    noteInvited: (tx, invitationId) => noteForEmail(tx, 'invited', invitationId),
    dropMedia: (tx, mediaId) => dropMedia(tx, trash, mediaId),
  })
  const identity = createIdentity({ ...settings, signIn, db: database, safety, sendsEmail: email !== null })
  const circles = createCircles({ ...settings, db: database, limits, trash, now, safety })
  const invitations = createInvitations({
    ...settings,
    db: database,
    signIn,
    messages,
    limits,
    newAccounts,
    guessing,
    counting,
    trash,
    isClosing,
    safety,
    wake,
  })
  const passkeys = createPasskeys({
    ...settings,
    db: database,
    signIn,
    guessing,
    newAccounts,
    phones,
    invitations,
    safety,
    now,
    enterAs: (loginId, began) => identity.enterAs(loginId, began),
    passkeys: createPasskeyCheck(passkeySiteOf(settings)),
  })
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
    safety,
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
  /** What was just let through may be a letter to tell somebody about, or a story to work on. Events come before jobs, because a job may need what they make. */
  async function work(): Promise<void> {
    await safety.tick()
    await letters.noteLandings().catch(settings.report)
    await events.tick()
    await jobs.tick()
  }
  function wake(): void {
    settings.background(work())
  }
  const profiles = createProfiles(database, media, safety)
  const stories = createStories({
    ...settings,
    db: database,
    files,
    jobs,
    media,
    wake,
    safety,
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

  const posts = createPosts({ db: database, media, safety, contentsOf: letters.contentsOf })
  const memories = createMemories({ db: database, media, now, safety })
  const timelines = createTimelines(database, now)
  const words = createWords(database, jobs)
  const theatre = createTheatre(database, jobs)
  const children = createChildren({
    ...settings,
    db: database,
    jobs,
    theatre,
    stories,
    safety,
    waysIn: passkeys.waysIn,
  })
  const voices = createVoices({ ...settings, db: database, media, trash })
  const readings = createReadings({ ...settings, db: database, files, shelf, trash, wake })
  const consent: Modules['consent'] = {
    see: (personId) => readConsents(database, personId),
    choose: async (personId, choice) => {
      const forget = async (tx: DatabasePort) => {
        await forgetConversationsOf(tx, personId)
        await forgetWhatAiMadeOf(tx, trash, personId)
      }
      await database.transaction((tx) => setConsent(tx, personId, choice, () => forget(tx)))
      settings.background(trash.empty())
    },
  }
  const helper = createHelper({ ...settings, db: database, can, ai: jobs.helper, media, letters, stories, now })
  const app = createApp(
    createHandlers({
      identity,
      children,
      profiles,
      circles,
      closing,
      guessing,
      newAccounts,
      phones,
      helper,
      invitations,
      letters,
      media,
      memories,
      passkeys,
      posts,
      timelines,
      readings,
      safety,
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
