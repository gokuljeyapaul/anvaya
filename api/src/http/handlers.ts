import type { ErrorCode, Input, Person, PersonId } from '@anvaya/shared'
import type { Circles, Closing, Invitations, Profiles } from '../core/circles'
import type { Letters } from '../core/letters'
import type { MediaDoor } from '../core/media'
import type { Memories } from '../core/memories'
import type { Posts } from '../core/posts'
import type { Readings } from '../core/readings'
import type { Stories } from '../core/stories'
import type { Theatre } from '../core/theatre'
import type { Timelines } from '../core/timelines'
import type { Voices } from '../core/voices'
import type { Words } from '../core/words'
import type { Identity, Session } from '../identity'
import { AppError } from './app-error'
import type { Handlers } from './types'

export interface Modules {
  circles: Circles
  closing: Closing
  profiles: Profiles
  identity: Identity
  invitations: Invitations
  letters: Letters
  media: MediaDoor
  memories: Memories
  posts: Posts
  timelines: Timelines
  readings: Readings
  stories: Stories
  words: Words
  theatre: Theatre
  voices: Voices
  consent: (personId: PersonId, choice: Input<'setConsent'>) => Promise<void>
}

const DONE = { done: true } as const

/** Connects each endpoint to the module that does the work. No decisions are made here. */
export function createHandlers({
  circles,
  closing,
  profiles,
  identity,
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
}: Modules): Handlers {
  return {
    signUp: async (input, { setSession }) => enter(await identity.signUp(input), setSession),
    signIn: async (input, { setSession }) => enter(await identity.signIn(input), setSession),
    startGoogle: () => identity.startGoogle(),
    finishGoogle: async (input, { setSession }) => enter(await identity.finishGoogle(input), setSession),

    signOut: async (_input, { sessionToken, setSession }) => {
      await identity.signOut(sessionToken)
      setSession(null)
      return DONE
    },
    requestPasswordReset: ({ email }) => {
      identity.requestPasswordReset(email)
      return Promise.resolve(DONE)
    },
    finishPasswordReset: async (input) => {
      if (!(await identity.finishPasswordReset(input))) throw new AppError('link_unusable')
      return DONE
    },

    seeProfile: (_input, { caller }) => profiles.see(caller.personId),
    closeAccount: async (proof, { caller: { personId }, setSession }) => {
      const proved = await identity.prove(personId, proof)
      if (!proved) throw new AppError('wrong_credentials')
      allow(await closing.account(personId, proved.email), 'closed')
      setSession(null)
      return DONE
    },
    updateProfile: async (input, { caller }) => orInvalid(await profiles.update(caller.personId, input)),

    home: async (_input, { caller: { personId } }) => {
      const [me, mine, news] = await Promise.all([
        identity.me(personId),
        circles.of(personId),
        stories.newsFor(personId),
      ])
      return { me, circles: mine, news }
    },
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
    setRole: async (input, { caller }) => orRefused(await circles.setRole(caller.personId, input)),
    setMemberCity: async (input, { caller }) => orRefused(await circles.setCity(caller.personId, input)),
    leaveCircle: async ({ circleId }, { caller }) => {
      allow(await circles.leave(caller.personId, circleId), 'removed')
      return DONE
    },

    invite: async (input, { caller }) => {
      allow(await invitations.invite(caller.personId, input), 'invited')
      return DONE
    },
    seeInvitation: async (input) => {
      const invitation = await invitations.see(input)
      if (!invitation) throw new AppError('link_unusable')
      return invitation
    },
    declineInvitation: async (input) => {
      if (!(await invitations.decline(input))) throw new AppError('link_unusable')
      return DONE
    },
    acceptInvitation: async (input, { caller }) => {
      allow(await invitations.accept(caller.personId, input), 'accepted')
      return DONE
    },
    join: async (input, { setSession }) => {
      const joined = await invitations.join(input)
      return enter(joined === 'email_taken' ? null : orRefused(joined), setSession)
    },

    sendLetter: async (input, { caller }) => {
      const sent = await letters.send(caller.personId, input)
      if (typeof sent === 'object' && 'cityNeeded' in sent) throw new AppError('city_needed', sent.cityNeeded)
      return orRefused(sent)
    },
    seeLetters: async (paging, { caller }) => orInvalid(await timelines.letters(caller.personId, paging)),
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
    startAnswerUpload: ({ contentType }, { caller }) => stories.startUpload(caller.personId, contentType),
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
    markHeard: async ({ threadId }, { caller }) => {
      await stories.markHeard(caller.personId, threadId)
      return DONE
    },
    reply: async (input, { caller }) => orRefused(orInvalid(await stories.reply(caller.personId, input))),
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

    keepWord: async (input, { caller }) => orInvalid(await words.keep(caller.personId, input)),
    ourWords: ({ circleId }, { caller }) => words.ours(caller.personId, circleId),

    seeShow: ({ turnId }, { caller }) => theatre.see(caller.personId, turnId),
    directShow: async (input, { caller }) => orInvalid(await theatre.direct(caller.personId, input)),

    seeVoice: async (_input, { caller }) => ({ voice: await voices.see(caller.personId) }),
    lendVoice: async (input, { caller }) => ({ voice: orInvalid(await voices.lend(caller.personId, input)) }),
    takeVoiceBack: async (_input, { caller }) => {
      await voices.takeBack(caller.personId)
      return DONE
    },
    seeVoices: async ({ circleId }) => ({ people: await voices.inCircle(circleId) }),

    seeTales: () => Promise.resolve({ tales: readings.tales() }),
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

/** Null from a module means the request asked for something that can't be. */
function orInvalid<T>(result: T | null): T {
  if (result === null) throw new AppError('invalid_request')
  return result
}

/** Null from a module means it went away since can() looked. */
function orMissing<T>(result: T | null): T {
  if (result === null) throw new AppError('not_found')
  return result
}

/** A module may instead say why not, in the words of the contract's errors. */
function orRefused<T extends object>(result: T | ErrorCode): T {
  if (typeof result === 'string') throw new AppError(result)
  return result
}

function allow<Done extends string>(result: Done | ErrorCode, done: Done): void {
  if (result !== done) throw new AppError(result as ErrorCode)
}

function enter(session: Session | null, setSession: (token: string) => void): Person {
  if (!session) throw new AppError('wrong_credentials')
  setSession(session.token)
  return session.person
}
