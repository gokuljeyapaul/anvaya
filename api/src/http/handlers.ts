import type { Input, Person, PersonId } from '@anvaya/shared'
import type { Circles, Invitations } from '../core/circles'
import type { Stories } from '../core/stories'
import type { Theatre } from '../core/theatre'
import type { Words } from '../core/words'
import type { Identity, Session } from '../identity'
import { AppError } from './app-error'
import type { Handlers } from './types'

export interface Modules {
  circles: Circles
  identity: Identity
  invitations: Invitations
  stories: Stories
  words: Words
  theatre: Theatre
  consent: (personId: PersonId, choice: Input<'setConsent'>) => Promise<void>
}

const DONE = { done: true } as const

/** Connects each endpoint to the module that does the work. No decisions are made here. */
export function createHandlers({
  circles,
  identity,
  invitations,
  stories,
  words,
  theatre,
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

    home: async (_input, { caller: { personId } }) => {
      const [me, mine, news] = await Promise.all([
        identity.me(personId),
        circles.of(personId),
        stories.newsFor(personId),
      ])
      return { me, circles: mine, news }
    },
    startCircle: (input, { caller }) => circles.start(caller.personId, input),
    seeCircle: ({ circleId }, { caller }) => circles.see(caller.personId, circleId),

    removeMember: async (input) => {
      if (!(await circles.remove(input))) throw new AppError('invalid_request')
      return DONE
    },

    invite: async (input, { caller }) => {
      if (!(await invitations.invite(caller.personId, input))) throw new AppError('invalid_request')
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
      if (!(await invitations.accept(caller.personId, input))) throw new AppError('link_unusable')
      return DONE
    },
    join: async (input, { setSession }) => {
      const joined = await invitations.join(input)
      if (joined === 'link_unusable') throw new AppError('link_unusable')
      return enter(joined === 'email_taken' ? null : joined, setSession)
    },

    startUpload: ({ contentType }, { caller }) => stories.startUpload(caller.personId, contentType),
    ask: async (input, { caller }) => orInvalid(await stories.ask(caller.personId, input)),
    cancelLink: async ({ threadId }) => {
      await stories.cancelLink(threadId)
      return DONE
    },

    seeQuestion: (_input, { caller }) => stories.seeQuestion(caller),
    startAnswerUpload: ({ contentType }, { caller }) => stories.startUpload(caller.personId, contentType),
    answer: async (input, { caller }) => {
      const answered = await stories.answer(caller, input)
      if (answered === 'recording_missing') throw new AppError('invalid_request')
      if (answered === 'link_used') throw new AppError('link_unusable')
      return DONE
    },

    seeThread: ({ threadId }, { caller }) => stories.seeThread(caller.personId, threadId),
    markHeard: async ({ threadId }, { caller }) => {
      await stories.markHeard(caller.personId, threadId)
      return DONE
    },
    reply: async (input, { caller }) => orInvalid(await stories.reply(caller.personId, input)),
    deleteTurn: async ({ turnId }) => {
      await stories.deleteTurn(turnId)
      return DONE
    },
    play: async ({ turnId }) => {
      const link = await stories.play(turnId)
      if (!link) throw new AppError('not_found')
      return link
    },

    confirmSpeaker: async ({ turnId }, { caller }) => orInvalid(await stories.confirmSpeaker(caller.personId, turnId)),

    keepWord: async (input, { caller }) => orInvalid(await words.keep(caller.personId, input)),
    ourWords: ({ circleId }, { caller }) => words.ours(caller.personId, circleId),

    seeShow: ({ turnId }, { caller }) => theatre.see(caller.personId, turnId),
    directShow: async (input, { caller }) => orInvalid(await theatre.direct(caller.personId, input)),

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

function enter(session: Session | null, setSession: (token: string) => void): Person {
  if (!session) throw new AppError('wrong_credentials')
  setSession(session.token)
  return session.person
}
