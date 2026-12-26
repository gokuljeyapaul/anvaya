import type { TurnId } from '@anvaya/shared'
import type { Anvaya, Ports, Settings } from './anvaya-needs'
import { createCan } from './access/can'
import { createCounting } from './access/counting'
import { createGuessing } from './access/guessing'
import { createKnownPhones } from './access/known-phones'
import { createNewAccounts } from './access/new-accounts'
import { circleLimits } from './circle-limits'
import { DAYS_MAX, KM_A_DAY } from './letter-times'
import { mediaLimits } from './media-limits'
import { createAdmins, createTellAdmins, endingAdminsToo } from './core/admins'
import { createChildren } from './core/children'
import {
  closeCircle,
  createCircles,
  createClosing,
  createInvitations,
  createProfiles,
  forgetUnneeded,
} from './core/circles'
import { createHelper } from './core/helper'
import { createHome } from './core/home'
import { createHousekeeping, createWipe } from './core/housekeeping'
import { createLetters } from './core/letters'
import { createMedia, dropMedia } from './core/media'
import { createMemories } from './core/memories'
import { createMessages } from './core/messages'
import { createPasskeys } from './core/passkeys'
import { createPosts } from './core/posts'
import { createReadings } from './core/readings'
import { createSafety } from './core/safety'
import { createStories } from './core/stories'
import { createSharing, createWaiting } from './core/sharing'
import { createShelf } from './core/tales'
import { createTags } from './core/tags'
import { createTheatre } from './core/theatre'
import { createTimelines } from './core/timelines'
import { createTrash } from './core/trash'
import { createVoices } from './core/voices'
import { createWords } from './core/words'
import { createEvents, isUnderWay, saveEvent } from './events'
import type { EventKind } from './events'
import { createConsent } from './consent'
import { createAdminDoor } from './http/admin-door'
import { createApp } from './http/create-app'
import { addCallbacks } from './http/callbacks'
import { createHandlers } from './http/handlers'
import { createIdentify } from './http/identify'
import { createTakeOver } from './http/take-over'
import { createIdentity } from './identity'
import { createJobs, DAILY_SHARE_PAISE } from './jobs'
import { createPasskeyCheck } from './integrations/passkeys'
import { passkeySiteOf } from './passkey-settings'
import { withSafetyLimits } from './safety-settings'
import { SHARE_WAIT_MINUTES } from './share-wait'
import { watching } from './watching'
import type { DatabasePort } from './integrations/ports'
export type { Anvaya, Ports, Settings } from './anvaya-needs'

/** Puts Anvaya together. The only place where modules meet the outside world. */
export function createAnvaya(outside: Ports, settings: Settings): Anvaya {
  const now = settings.now ?? (() => new Date())
  const { ports, playLink, changes, everyMinute } = watching(outside, { ...settings, now })
  const { database, signIn: kept, files, ai, email, ...forSafety } = ports
  const signIn = endingAdminsToo(database, kept)
  const common = { ...settings, db: database }
  const forWaiting = { shareWaitMinutes: settings.shareWaitMinutes ?? SHARE_WAIT_MINUTES, now }
  const waiting = createWaiting(forWaiting)
  const limits = circleLimits(settings)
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
  const noteLeft = async (tx: DatabasePort, turnId: TurnId) => {
    if (await messages.hasSomebodyToTell(tx, turnId)) await noteForEmail(tx, 'something_left', turnId)
  }
  const can = createCan(database, now)
  const tellAdmins = createTellAdmins((tx, caseId) => noteForEmail(tx, 'case_waits', caseId))
  const safety = createSafety({
    ...withSafetyLimits(settings),
    ...forSafety,
    db: database,
    files,
    counting,
    can,
    now,
    tellAdmins,
    cleanFiles: () => events.tick(),
    wake: () => {
      settings.background(work().then(() => trash.empty()))
    },
    beginJobs: (tx, turnId) => jobs.begin(tx, turnId),
    writtenDown: (turnId) => jobs.writtenDown(turnId as TurnId),
    forgetWritten: (tx, turnId) => jobs.forgetWritten(tx, turnId as TurnId),
    countSeconds: (voice) => media.recordings.countSeconds(voice),
    noteLeft,
    noteInvited: (tx, invitationId) => noteForEmail(tx, 'invited', invitationId),
    dropMedia: (tx, mediaId) => dropMedia(tx, trash, mediaId),
  })
  const admins = createAdmins({
    ...common,
    ...forWaiting,
    files,
    trash,
    signIn,
    messages,
    counting,
    tellAdmins,
    safety,
    wake,
  })
  const identity = createIdentity({ ...settings, signIn, db: database, safety, sendsEmail: email !== null })
  const circles = createCircles({ ...settings, db: database, limits, trash, now, safety })
  const invitations = createInvitations({
    ...common,
    signIn,
    messages,
    limits,
    newAccounts,
    guessing,
    counting,
    trash,
    isClosing: (loginId: string) => isUnderWay(database, 'account_closed', loginId),
    safety,
    wake,
  })
  const passkeys = createPasskeys({
    ...common,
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
    ...common,
    files,
    playLink,
    trash,
    now,
    limits: mediaLimits(settings),
    noteArrival: (tx, mediaId) => saveEvent(tx, 'media_arrived', mediaId),
    wake,
  })
  const letters = createLetters({
    ...forWaiting,
    db: database,
    media,
    messages,
    safety,
    times: { kmADay: settings.letterKmADay ?? KM_A_DAY, daysMax: settings.letterDaysMax ?? DAYS_MAX },
    noteLanded: (tx, deliveryId) => noteForEmail(tx, 'letter_landed', deliveryId),
    forgetUnneeded: (tx, personIds) => forgetUnneeded(tx, trash, personIds),
    wake,
  })
  const events = createEvents({
    ...common,
    handlers: {
      media_arrived: media.look,
      account_closed: (loginId) => identity.forgetLogin(loginId),
      letter_landed: (deliveryId) => letters.tell(deliveryId),
      invited: (invitationId) => invitations.tell(invitationId),
      something_left: (turnId) => messages.somethingLeft(turnId as TurnId),
      case_waits: (caseId) => admins.tell(caseId),
    },
  })
  /** What was just let through may be a letter to tell somebody about, or a story to work on. Events come before jobs, because a job may need what they make. */
  async function work(hasToTell = () => Promise.resolve(true)): Promise<void> {
    await safety.tick()
    if (await hasToTell()) {
      for (const tell of [letters.noteLandings, stories.noteOpenings]) await tell().catch(settings.report)
    }
    await events.tick()
    await jobs.tick()
  }
  function wake(): void {
    settings.background(work())
  }
  const profiles = createProfiles(database, media, safety)
  const stories = createStories({
    ...settings,
    ...forWaiting,
    noteLeft,
    db: database,
    playLink,
    jobs,
    media,
    counting,
    wake,
    safety,
    trash,
    forgetUnneeded: (tx, personIds) => forgetUnneeded(tx, trash, personIds),
  })
  const closing = createClosing({
    ...common,
    jobs,
    trash,
    now,
    noteClosed: (tx, loginId) => saveEvent(tx, 'account_closed', loginId),
    wake,
  })
  const posts = createPosts({ db: database, media, safety, waiting, contentsOf: letters.contentsOf })
  const memories = createMemories({ db: database, media, now, safety, waiting })
  const sharing = createSharing({ ...settings, ...forWaiting, db: database, safety })
  const tags = createTags({ db: database, safety })
  const words = createWords(database, jobs)
  const theatre = createTheatre(database, jobs)
  const children = createChildren({ ...common, now, jobs, theatre, stories, waysIn: passkeys.waysIn })
  const voices = createVoices({ ...settings, db: database, media, trash })
  const readings = createReadings({ ...settings, db: database, playLink, shelf, trash, wake })
  const consent = createConsent({ ...settings, db: database, jobs, trash, wake })
  const helper = createHelper({ ...settings, db: database, can, aiFor: jobs.helperFor, media, letters, stories, now })
  const app = createApp(
    createHandlers({
      admins,
      identity,
      children,
      profiles,
      changes,
      circles,
      closing,
      guessing,
      newAccounts,
      phones,
      helper,
      home: createHome({ db: database, circles, now }),
      invitations,
      letters,
      media,
      memories,
      passkeys,
      posts,
      timelines: createTimelines(database, now),
      readings,
      safety,
      sharing,
      stories,
      tags,
      words,
      theatre,
      voices,
      consent,
    }),
    {
      ...settings,
      checkDatabase: () => database.query('select 1'),
      can,
      admins: createAdminDoor({ identity, sessions: admins.sessions }),
      identify: createIdentify({ identity, stories, guessing }),
      takeOver: createTakeOver({ identity, view: children.view }),
    },
  )
  addCallbacks(app, ai.speech, jobs)
  const tick = async () => {
    await work(everyMinute)
    await media.clearLateUploads().catch(settings.report)
    await helper.clearEnded().catch(settings.report)
    await trash.empty()
  }
  const housekeeping = createHousekeeping({
    ...common,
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
