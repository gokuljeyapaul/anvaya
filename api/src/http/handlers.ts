import type { Input, PersonId } from '@anvaya/shared'
import type { Guessing } from '../access/guessing'
import type { Children } from '../core/children'
import type { Circles, Closing, Invitations, Profiles } from '../core/circles'
import type { Letters } from '../core/letters'
import type { MediaDoor } from '../core/media'
import type { Memories } from '../core/memories'
import type { Passkeys } from '../core/passkeys'
import type { Posts } from '../core/posts'
import type { Readings } from '../core/readings'
import type { Stories } from '../core/stories'
import type { Theatre } from '../core/theatre'
import type { Timelines } from '../core/timelines'
import type { Voices } from '../core/voices'
import type { Words } from '../core/words'
import type { Identity } from '../identity'
import { AppError } from './app-error'
import { createChildrenHandlers } from './children-handlers'
import { createPasskeyHandlers } from './passkey-handlers'
import { allow, DONE, enter, orInvalid, orMissing, orRefused, whole } from './results'
import type { Handlers } from './types'

export interface Modules {
  children: Children
  circles: Circles
  closing: Closing
  guessing: Guessing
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
  stories: Stories
  words: Words
  theatre: Theatre
  voices: Voices
  consent: (personId: PersonId, choice: Input<'setConsent'>) => Promise<void>
}

/** Connects each endpoint to the module that does the work. No decisions are made here. */
export function createHandlers({
  children,
  circles,
  closing,
  guessing,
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
  stories,
  words,
  theatre,
  voices,
  consent,
}: Modules): Handlers {
  const refuseLink = async (address: string): Promise<never> => {
    throw new AppError((await guessing.isOneTooMany(address)) ? 'too_many_tries' : 'link_unusable')
  }

  return {
    ...createPasskeyHandlers(passkeys, refuseLink),
    ...createChildrenHandlers(children),

    signUp: async (input, { setSession }) => enter(await identity.signUp(input), setSession),
    signIn: async (input, { address, setSession }) =>
      enter(await guessing.signIn(input.email, address, () => identity.signIn(input)), setSession),

    signOut: async (_input, { sessionToken, setSession }) => {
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
    finishPasswordReset: async (input, { address }) =>
      (await identity.finishPasswordReset(input)) ? DONE : refuseLink(address),

    seeProfile: (_input, { caller }) => profiles.see(caller.personId),
    closeAccount: async (proof, { caller: { personId }, setSession }) => {
      const { email } = orRefused(await passkeys.waysIn.proveToClose(personId, proof))
      allow(await closing.account(personId, email), 'closed')
      setSession(null)
      return DONE
    },
    updateProfile: async (input, { caller }) => orInvalid(await profiles.update(caller.personId, input)),

    seeCircles: async (_input, { caller }) => whole(await circles.of(caller.personId)),
    startCircle: (input, { caller }) => circles.start(caller.personId, input),
    seeCircle: ({ circleId }, { caller }) => {
      circles.noteOpened(circleId)
      return circles.see(caller.personId, circleId)
    },
    closeCircle: async (input, { caller }) => {
      allow(await closing.circle(caller.personId, input), 'closed')
      return DONE
    },

    removeMember: async (input, { caller }) => {
      allow(await circles.remove(caller.personId, input), 'removed')
      return DONE
    },
    seeMembers: async ({ circleId }, { caller }) => whole((await circles.see(caller.personId, circleId)).members),
    seeMember: async (which, { caller }) => orMissing(await circles.member(caller.personId, which)),
    changeMember: async (input, { caller }) => orRefused(await circles.change(caller.personId, input)),
    changeRelationship: async (input, { caller }) => orRefused(await circles.relate(caller.personId, input)),
    leaveCircle: async ({ circleId }, { caller }) => {
      allow(await circles.leave(caller.personId, circleId), 'removed')
      return DONE
    },

    invite: async (input, { caller }) => ({
      ...DONE,
      ...orRefused(await invitations.invite(caller.personId, input)),
    }),
    seeInvitation: async (_input, { address, invitation }) =>
      (await invitations.see(invitation)) ?? refuseLink(address),
    declineInvitation: async (_input, { address, invitation }) =>
      (await invitations.decline(invitation)) ? DONE : refuseLink(address),
    acceptInvitation: async (_input, { address, caller, invitation }) => {
      const accepted = await invitations.accept(caller.personId, invitation)
      if (accepted === 'link_unusable') return refuseLink(address)
      allow(accepted, 'accepted')
      return DONE
    },
    join: async (input, { address, invitation, setSession }) => {
      const joined = await invitations.join(invitation, input)
      if (joined === 'link_unusable') return refuseLink(address)
      if (joined !== 'email_taken') return enter(joined, setSession)
      // It may be the password that was wrong, so this is a way to guess one too.
      return enter((await guessing.isOneTooMany(address)) ? 'too_many_tries' : null, setSession)
    },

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
    readLetterIn: async (input) => orRefused(await letters.readIn(input)),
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

    createPost: async (input, { caller }) => orInvalid(await posts.create(caller.personId, input)),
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

    startUpload: ({ contentType }, { caller }) => stories.startUpload(caller.personId, contentType),
    ask: async (input, { caller }) => orRefused(orInvalid(await stories.ask(caller.personId, input))),
    cancelLink: async ({ threadId }) => {
      await stories.cancelLink(threadId)
      return DONE
    },

    seeQuestion: (_input, { caller }) => stories.seeQuestion(caller),
    startAnswerUpload: async ({ contentType }, { caller }) => {
      const upload = await stories.startAnswerUpload(caller, contentType)
      if (!upload) throw new AppError('link_unusable')
      return upload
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
    markHeard: async ({ threadId }, { caller }) => {
      await stories.markHeard(caller.personId, threadId)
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

    confirmSpeaker: async ({ turnId }, { caller }) => orInvalid(await stories.confirmSpeaker(caller.personId, turnId)),

    keepWord: async (input, { caller, wasThere }) => {
      const { word, isNew } = orInvalid(await words.keep(caller.personId, input))
      if (!isNew) wasThere()
      return word
    },
    ourWords: async ({ circleId }, { caller }) => whole(await words.ours(caller.personId, circleId)),

    seeShow: ({ turnId }, { caller }) => theatre.see(caller.personId, turnId),
    directShow: async (input, { caller }) => orInvalid(await theatre.direct(caller.personId, input)),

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

    setConsent: async (input, { caller }) => {
      await consent(caller.personId, input)
      return DONE
    },
  }
}
