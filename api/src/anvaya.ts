import type { PersonId, TurnId } from '@anvaya/shared'
import type { Hono } from 'hono'
import type { Ports, Settings } from './anvaya-needs'
import { createCan } from './access/can'
import { createCounting } from './access/counting'
import { createGuessing } from './access/guessing'
import { createKnownPhones } from './access/known-phones'
import { createNewAccounts } from './access/new-accounts'
import { createSentOnce } from './access/sent-once'
import { CORE_MAX, PEOPLE_MAX } from './circle-limits'
import { DAYS_MAX, KM_A_DAY } from './letter-times'
import { mediaLimits } from './media-limits'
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
import type { CleanUp, CleanUpInput } from './core/housekeeping'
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
import { withSafetyLimits } from './safety-settings'
import type { DatabasePort } from './integrations/ports'

export type { Ports, Settings } from './anvaya-needs'

export interface Anvaya {
  app: Hono
  /** Retries and catches up. Called every few minutes. */
  tick: () => Promise<void>
  /** Clears what is no longer needed, or only says what would go. Never part of `tick`: a nightly run calls it. */
  cleanUp: (input: CleanUpInput) => Promise<CleanUp>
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
    ...withSafetyLimits(settings),
    ...forSafety,
    db: database,
    files,
    counting,
    can,
    now,
    cleanFiles: () => events.tick(),
    wake: () => {
      settings.background(work().then(() => trash.empty()))
    },
    beginJobs: (tx, turnId) => jobs.begin(tx, turnId),
    writtenDown: (turnId) => jobs.writtenDown(turnId as TurnId),
    forgetWritten: (tx, turnId) => jobs.forgetWritten(tx, turnId as TurnId),
    countSeconds: (voice) => media.recordings.countSeconds(voice),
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
  const jobs = createJobs({
    ...settings,
    dailySharePaise: settings.dailySharePaise ?? DAILY_SHARE_PAISE,
    db: database,
    files,
    ai,
    trash,
    tales: shelf,
    noteTried: (turnId) => void safety.lookAgain({ kind: 'turn', id: turnId }),
  })
  const media = createMedia({
    ...settings,
    db: database,
    files,
    trash,
    now,
    limits: mediaLimits(settings),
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
    counting,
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
    waysIn: passkeys.waysIn,
  })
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
      await database.transaction((tx) => setConsent(tx, personId, choice, whatAiMadeOf(tx, personId)))
      settings.background(trash.empty())
      wake()
    },
  }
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
      sentOnce: createSentOnce({ ...settings, db: database }),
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
