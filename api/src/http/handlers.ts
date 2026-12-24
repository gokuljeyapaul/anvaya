import type { Input, Person, PersonId } from '@anvaya/shared'
import type { Circles } from '../core/circles'
import type { Stories } from '../core/stories'
import type { Words } from '../core/words'
import type { Identity, Session } from '../identity'
import { AppError } from './app-error'
import type { Handlers } from './types'

export interface Modules {
  circles: Circles
  identity: Identity
  stories: Stories
  words: Words
  consent: (personId: PersonId, choice: Input<'setConsent'>) => Promise<void>
}

/** Connects each endpoint to the module that does the work. No decisions are made here. */
export function createHandlers({ circles, identity, stories, words, consent }: Modules): Handlers {
  return {
    signUp: async (input, { setSession }) => enter(await identity.signUp(input), setSession),
    signIn: async (input, { setSession }) => enter(await identity.signIn(input), setSession),
    startGoogle: () => identity.startGoogle(),
    finishGoogle: async (input, { setSession }) => enter(await identity.finishGoogle(input), setSession),

    startCircle: (input, { caller }) => circles.start(caller.personId, input),
    seeCircle: ({ circleId }, { caller }) => circles.see(caller.personId, circleId),

    startUpload: ({ contentType }, { caller }) => stories.startUpload(caller.personId, contentType),
    ask: async (input, { caller }) => orInvalid(await stories.ask(caller.personId, input)),
    cancelLink: async ({ threadId }) => {
      await stories.cancelLink(threadId)
      return { done: true }
    },

    seeQuestion: (_input, { caller }) => stories.seeQuestion(caller),
    startAnswerUpload: ({ contentType }, { caller }) => stories.startUpload(caller.personId, contentType),
    answer: async (input, { caller }) => {
      const answered = await stories.answer(caller, input)
      if (answered === 'recording_missing') throw new AppError('invalid_request')
      if (answered === 'link_used') throw new AppError('link_unusable')
      return { done: true }
    },

    seeThread: ({ threadId }, { caller }) => stories.seeThread(caller.personId, threadId),
    play: async ({ turnId }) => {
      const link = await stories.play(turnId)
      if (!link) throw new AppError('not_found')
      return link
    },

    confirmSpeaker: async ({ turnId }, { caller }) => orInvalid(await stories.confirmSpeaker(caller.personId, turnId)),

    keepWord: async (input, { caller }) => orInvalid(await words.keep(caller.personId, input)),
    ourWords: ({ circleId }, { caller }) => words.ours(caller.personId, circleId),

    setConsent: async (input, { caller }) => {
      await consent(caller.personId, input)
      return { done: true }
    },
  }
}

/** Null from a module means the request asked for something that can't be. */
function orInvalid<T>(result: T | null): T {
  if (result === null) throw new AppError('invalid_request')
  return result
}

function enter(session: Session | null, setSession: (token: string) => void): Person {
  if (!session) throw new AppError('wrong_credentials')
  setSession(session.token)
  return session.person
}
