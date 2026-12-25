import type { Consent, Input, PersonId } from '@anvaya/shared'
import type { Guessing } from '../access/guessing'
import type { KnownPhones } from '../access/known-phones'
import type { NewAccounts } from '../access/new-accounts'
import type { Children } from '../core/children'
import type { Circles, Closing, Invitations, Profiles } from '../core/circles'
import type { Helper } from '../core/helper'
import type { Letters } from '../core/letters'
import type { MediaDoor } from '../core/media'
import type { Memories } from '../core/memories'
import type { Passkeys } from '../core/passkeys'
import type { Posts } from '../core/posts'
import type { Readings } from '../core/readings'
import type { Safety } from '../core/safety'
import type { Stories } from '../core/stories'
import type { Theatre } from '../core/theatre'
import type { Timelines } from '../core/timelines'
import type { Voices } from '../core/voices'
import type { Words } from '../core/words'
import type { Identity } from '../identity'
import { AppError } from './app-error'
import { createCircleHandlers } from './circle-handlers'
import { createChildrenHandlers } from './children-handlers'
import { createHelperHandlers } from './helper-handlers'
import { createSafetyHandlers } from './safety-handlers'
import { createPasskeyHandlers } from './passkey-handlers'
import { allow, DONE, enter, orInvalid, orMissing, orRefused, whole } from './results'
import type { RefuseLink } from './results'
import type { Handlers } from './types'

export interface Modules {
  children: Children
  circles: Circles
  closing: Closing
  guessing: Guessing
  newAccounts: NewAccounts
  phones: KnownPhones
  helper: Helper
  profiles: Profiles
  identity: Identity
  invitations: Invitations
  letters: Letters
  media: MediaDoor
  memories: Memories
  passkeys: Passkeys
  posts: Posts
  timelines: Timelines
  readings: Readings
  safety: Safety
  stories: Stories
  words: Words
  theatre: Theatre
  voices: Voices
  consent: {
    see: (personId: PersonId) => Promise<Consent[]>
    choose: (personId: PersonId, choice: Input<'setConsent'>) => Promise<void>
  }
}

/** Connects each endpoint to the module that does the work. No decisions are made here. */
export function createHandlers({
  children,
  circles,
  closing,
  guessing,
  newAccounts,
  phones,
  helper,
  profiles,
  identity,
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
}: Modules): Handlers {
  const refuseLink: RefuseLink = async (address) => {
    throw new AppError((await guessing.isOneTooMany(address)) ? 'too_many_tries' : 'link_unusable')
  }

  return {
    ...createPasskeyHandlers(passkeys, refuseLink),
    ...createCircleHandlers({ circles, closing, phones, waysIn: passkeys.waysIn, invitations }, refuseLink),
    ...createChildrenHandlers(children, timelines),
    ...createHelperHandlers(helper),
    ...createSafetyHandlers(safety),

    signUp: async (input, { address, phone, setPhone, setSession }) => {
      const make = () => guessing.newEmail(address, () => identity.signUp(input))
      const person = enter(await newAccounts.make(address, 'alone', make), setSession)
      setPhone(await phones.remember(phone, person.id, input.email))
      return person
    },
    signIn: async (input, { address, phone, setPhone, setSession }) => {
      const knock = { email: input.email, address, phone: await phones.find(phone, input.email) }
      const person = enter(await guessing.signIn(knock, () => identity.signIn(input, address)), setSession)
      setPhone(await phones.remember(phone, person.id, input.email))
      return person
    },

    signOut: async (_input, { sessionToken, setSession }) => {
      if (sessionToken !== null) await helper.endOnPhone(sessionToken)
      await identity.signOut(sessionToken)
      setSession(null)
      return DONE
    },
    requestPasswordReset: async ({ email }, { address }) => {
      if (!identity.sendsEmail) throw new AppError('not_ready')
      if (!(await guessing.mayAskForReset(email, address))) throw new AppError('too_many_tries')
      identity.requestPasswordReset(email)
      return DONE
    },

    seeProfile: (_input, { caller }) => profiles.see(caller.personId),
    closeAccount: async ({ proof }, { caller: { personId }, address, setSession }) => {
      allow(await passkeys.waysIn.proveToClose(personId, 'close_account', proof, address), 'proved')
      allow(await closing.account(personId), 'closed')
      setSession(null)
      return DONE
    },
    updateProfile: async (input, { caller }) => orInvalid(await profiles.update(caller.personId, input)),

    sendLetter: async (input, { caller }) => {
      const sent = await letters.send(caller.personId, input)
      if (typeof sent === 'object' && 'cityNeeded' in sent) throw new AppError('city_needed', sent.cityNeeded)
      return orRefused(sent)
    },
    seeLetters: async (paging, { caller }) => orInvalid(await timelines.letters(caller.personId, paging)),
    seeEnvelopes: async (_input, { caller }) => whole(await letters.onTheWay(caller.personId)),
    seeLetter: async ({ letterId }, { caller }) => orMissing(await letters.see(caller.personId, letterId)),
    takeBackLetter: async ({ letterId }) => {
      allow(await letters.takeBack(letterId), 'taken_back')
      return DONE
    },
    removeLetter: async ({ letterId }, { caller }) => {
      allow(await letters.remove(caller.personId, letterId), 'removed')
      return DONE
    },
    readLetterIn: async (input, { caller }) => orRefused(await letters.readIn(caller.personId, input)),
    seeLetterIn: async (input) => orMissing(await letters.seeIn(input)),
    startLetterDraft: async (input, { caller }) => orRefused(await letters.startDraft(caller.personId, input)),
    seeLetterDraft: ({ draftId }) => letters.seeDraft(draftId),

    createMemory: async (input, { caller }) => orRefused(await memories.create(caller.personId, input)),
    seeMemories: async (paging, { caller }) => orInvalid(await timelines.ownMemories(caller.personId, paging)),
    seeCircleMemories: async (input, { caller }) => orInvalid(await timelines.memoriesOfCircle(caller.personId, input)),
    seeMemory: async ({ memoryId }, { caller }) => orMissing(await memories.see(caller.personId, memoryId)),
    changeMemory: async (input, { caller }) => orRefused(await memories.change(caller.personId, input)),
    deleteMemory: async ({ memoryId }) => {
      if (!(await memories.remove(memoryId))) throw new AppError('not_found')
      return DONE
    },
    shareMemory: async (input, { caller }) => {
      allow(await memories.share(caller.personId, input), 'shared')
      return DONE
    },
    unshareMemory: async (input) => {
      await memories.unshare(input)
      return DONE
    },

    startMedia: async (input, { caller }) => orRefused(await media.start(caller.personId, input)),
    finishMedia: async ({ mediaId }) => orInvalid(await media.finish(mediaId)),
    seeMedia: ({ mediaId }) => media.see(mediaId),
    deleteMedia: async ({ mediaId }) => {
      allow(await media.remove(mediaId), 'removed')
      return DONE
    },

    createPost: async (input, { caller }) => orRefused(await posts.create(caller.personId, input)),
    seePosts: async (which, { caller }) => orInvalid(await timelines.ownPosts(caller.personId, which)),
    changePost: async (input, { caller }) => orRefused(await posts.change(caller.personId, input)),
    seePost: async ({ postId }, { caller }) => orMissing(await posts.see(caller.personId, postId)),
    deletePost: async ({ postId }) => {
      if (!(await posts.remove(postId))) throw new AppError('not_found')
      return DONE
    },
    sharePost: async (input, { caller }) => {
      allow(await posts.share(caller.personId, input), 'shared')
      return DONE
    },
    unsharePost: async (input) => {
      await posts.unshare(input)
      return DONE
    },
    seeTimeline: async (paging, { caller }) => orInvalid(await timelines.own(caller.personId, paging)),
    seeCircleTimeline: async (input, { caller }) => {
      circles.noteOpened(input.circleId)
      return orInvalid(await timelines.ofCircle(caller.personId, input))
    },

    startUpload: async (input, { caller }) => orRefused(await stories.startUpload(caller.personId, input)),
    ask: async (input, { caller }) => orRefused(orInvalid(await stories.ask(caller.personId, input))),
    seeThreads: async (which, { caller }) => orInvalid(await stories.threadsIn(caller.personId, which)),
    handOver: async (input, { caller, wasThere }) => {
      const { isNew, ...asked } = orRefused(orInvalid(await stories.handOver(caller.personId, input)))
      if (!isNew) wasThere()
      return asked
    },
    seeGathering: async ({ threadId }, { caller }) => {
      const gathering = orMissing(await stories.seeGathering(caller.personId, threadId))
      circles.noteOpened(gathering.circleId)
      return gathering
    },
    addSide: async (input, { caller, wasThere }) => {
      const { turn, isNew } = orRefused(orInvalid(await stories.addSide(caller.personId, input)))
      if (!isNew) wasThere()
      return turn
    },
    seeSideHint: async (input, { caller }) => ({
      soundsLikeItsOwn: await stories.sideHint(caller.personId, input),
    }),
    leaveGathering: async ({ threadId }, { caller }) => {
      allow(await stories.leaveGathering(caller.personId, threadId), 'left')
      return DONE
    },
    cancelLink: async ({ threadId }) => {
      await stories.cancelLink(threadId)
      return DONE
    },

    seeQuestion: (_input, { caller }) => stories.seeQuestion(caller),
    startAnswerUpload: async (input, { caller }) => {
      const upload = await stories.startAnswerUpload(caller, input)
      if (!upload) throw new AppError('link_unusable')
      return orRefused(upload)
    },
    answer: async (input, { caller }) => {
      const answered = await stories.answer(caller, input)
      if (answered === 'recording_missing') throw new AppError('invalid_request')
      allow(answered === 'link_used' ? 'link_unusable' : answered, 'saved')
      return DONE
    },

    seeThread: async ({ threadId }, { caller }) => {
      const thread = await stories.seeThread(caller.personId, threadId)
      circles.noteOpened(thread.circleId)
      return thread
    },
    seeNews: async (paging, { caller }) => orInvalid(await stories.newsFor(caller.personId, paging)),
    markHeard: async (heard, { caller }) => {
      allow(orInvalid(await stories.markHeard(caller.personId, heard)), 'heard')
      return DONE
    },
    reply: async (input, { caller, wasThere }) => {
      const { turn, isNew } = orRefused(orInvalid(await stories.reply(caller.personId, input)))
      if (!isNew) wasThere()
      return turn
    },
    deleteTurn: async ({ turnId }) => {
      await stories.deleteTurn(turnId)
      return DONE
    },
    play: async ({ turnId }) => {
      const link = await stories.play(turnId)
      if (!link) throw new AppError('not_found')
      return orRefused(link)
    },

    confirmSpeaker: async ({ turnId }, { caller }) =>
      orRefused(orInvalid(await stories.confirmSpeaker(caller.personId, turnId))),

    keepWord: async (input, { caller, wasThere }) => {
      const { word, isNew } = orInvalid(await words.keep(caller.personId, input))
      if (!isNew) wasThere()
      return word
    },
    letWordGo: async ({ wordId }, { caller }) => {
      await words.letGo(caller.personId, wordId)
      return DONE
    },
    ourWords: async ({ circleId }, { caller }) => whole(await words.ours(caller.personId, circleId)),

    seeShow: ({ turnId }, { caller }) => theatre.see(caller.personId, turnId),
    directShow: async (input, { caller }) => orRefused(orInvalid(await theatre.direct(caller.personId, input))),

    seeVoice: async (_input, { caller }) => ({ voice: await voices.see(caller.personId) }),
    lendVoice: async (input, { caller }) => ({ voice: orInvalid(await voices.lend(caller.personId, input)) }),
    takeVoiceBack: async (_input, { caller }) => {
      await voices.takeBack(caller.personId)
      return DONE
    },
    seeVoices: async ({ circleId }, { caller }) => whole(await voices.inCircle(caller.personId, circleId)),

    seeTales: () => Promise.resolve(whole(readings.tales())),
    askForReading: async (input, { caller }) => orRefused(await readings.ask(caller.personId, input)),
    seeReadings: async (input, { caller }) => orInvalid(await readings.inCircle(caller.personId, input)),
    seeReading: async ({ readingId }, { caller }) => orMissing(await readings.see(caller.personId, readingId)),
    deleteReading: async ({ readingId }) => {
      if (!(await readings.remove(readingId))) throw new AppError('not_found')
      return DONE
    },

    seeConsents: async (_input, { caller }) => whole(await consent.see(caller.personId)),
    setConsent: async (input, { caller }) => {
      await consent.choose(caller.personId, input)
      return DONE
    },
  }
}
