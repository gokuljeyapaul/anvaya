import { z } from 'zod'
import { endpoints } from './endpoint'
import type { Action, ThingKind } from './endpoint'
import { AudioId, CircleId, PersonId, ThreadId, TurnId } from './ids'
import {
  AudioContentType,
  Circle,
  Email,
  KeptWord,
  Language,
  Name,
  NewsItem,
  Password,
  Person,
  Show,
  Thread,
  Timestamp,
  Turn,
} from './models'

const anyone = { who: 'anyone' } as const
const linkHolder = { who: 'link_holder' } as const
const signedIn = { who: 'signed_in' } as const
const member = <A extends Action, T extends ThingKind>(action: A, thing: T) =>
  ({ who: 'member', action, thing, param: `${thing}Id` }) as const

const none = z.object({})
const Done = z.object({ done: z.literal(true) })
const Token = z.string().min(32).max(256)
const Upload = z.object({ audioId: AudioId, uploadUrl: z.url(), expiresAt: Timestamp })
const PlayLink = z.object({ url: z.url(), expiresAt: Timestamp })
const AudioType = z.object({ contentType: AudioContentType })
const Said = z.union([
  z.object({ kind: z.literal('text'), text: z.string().trim().min(1).max(1000) }),
  z.object({ kind: z.literal('audio'), audioId: AudioId }),
])

/** Someone already in the circle without a login, such as Appa, or someone new to it. */
const Invitee = z.union([
  z.object({ kind: z.literal('already_here'), personId: PersonId }),
  z.object({ kind: z.literal('new'), name: Name, callName: Name, language: Language }),
])

/** Every request the interface can make. The backend and the web client are both built from this. */
export const contract = endpoints({
  // Accounts. The session itself travels in an HttpOnly cookie, never in a body.
  signUp: {
    method: 'POST',
    path: '/accounts',
    access: anyone,
    input: z.object({ name: Name, email: Email, password: Password, language: Language }),
    output: Person,
  },
  signIn: {
    method: 'POST',
    path: '/sessions',
    access: anyone,
    input: z.object({ email: Email, password: z.string().min(1).max(128) }),
    output: Person,
  },
  startGoogle: {
    method: 'POST',
    path: '/sessions/google',
    access: anyone,
    input: none,
    output: z.object({ url: z.url() }),
  },
  finishGoogle: {
    method: 'POST',
    path: '/sessions/google/finish',
    access: anyone,
    input: z.object({ code: z.string().min(1), state: z.string().min(1) }),
    output: Person,
  },
  signOut: { method: 'DELETE', path: '/sessions/current', access: signedIn, input: none, output: Done },
  requestPasswordReset: {
    method: 'POST',
    path: '/password-resets',
    access: anyone,
    input: z.object({ email: Email }),
    output: Done,
  },
  finishPasswordReset: {
    method: 'POST',
    path: '/password-resets/finish',
    access: anyone,
    input: z.object({ token: Token, password: Password }),
    output: Done,
  },

  // Home and circles
  home: {
    method: 'GET',
    path: '/home',
    access: signedIn,
    input: none,
    output: z.object({ me: Person, circles: z.array(Circle), news: z.array(NewsItem) }),
  },
  startCircle: {
    method: 'POST',
    path: '/circles',
    access: signedIn,
    input: z.object({ name: Name, teller: z.object({ name: Name, callName: Name, language: Language }) }),
    output: Circle,
  },
  seeCircle: {
    method: 'GET',
    path: '/circles/:circleId',
    access: member('see_circle', 'circle'),
    input: z.object({ circleId: CircleId }),
    output: Circle,
  },
  removeMember: {
    method: 'DELETE',
    path: '/circles/:circleId/members/:personId',
    access: member('remove_member', 'circle'),
    input: z.object({ circleId: CircleId, personId: PersonId }),
    output: Done,
  },

  // Invitations. Looking changes nothing: only join and decline do.
  invite: {
    method: 'POST',
    path: '/circles/:circleId/invitations',
    access: member('invite', 'circle'),
    input: z.object({ circleId: CircleId, email: Email, who: Invitee }),
    output: Done,
  },
  seeInvitation: {
    method: 'POST',
    path: '/invitations/see',
    access: anyone,
    input: z.object({ token: Token }),
    output: z.object({ invitedBy: Name, circleName: Name, name: Name, expiresAt: Timestamp }),
  },
  join: {
    method: 'POST',
    path: '/invitations/join',
    access: anyone,
    input: z.object({ token: Token, password: Password }),
    output: Person,
  },
  /** For someone who already has an account, signed in with the invited email. */
  acceptInvitation: {
    method: 'POST',
    path: '/invitations/accept',
    access: signedIn,
    input: z.object({ token: Token }),
    output: Done,
  },
  declineInvitation: {
    method: 'POST',
    path: '/invitations/decline',
    access: anyone,
    input: z.object({ token: Token }),
    output: Done,
  },

  // Asking
  startUpload: { method: 'POST', path: '/uploads', access: signedIn, input: AudioType, output: Upload },
  /** `linkUrl` opens without signing in only for a teller's first story. After that `expiresAt` is null. */
  ask: {
    method: 'POST',
    path: '/circles/:circleId/threads',
    access: member('ask', 'circle'),
    input: z.object({ circleId: CircleId, tellerId: PersonId, question: Said }),
    output: z.object({ thread: Thread, linkUrl: z.url(), expiresAt: Timestamp.nullable() }),
  },
  cancelLink: {
    method: 'DELETE',
    path: '/threads/:threadId/link',
    access: member('cancel_link', 'thread'),
    input: z.object({ threadId: ThreadId }),
    output: Done,
  },

  // Answering with a private link, without signing in
  seeQuestion: {
    method: 'GET',
    path: '/answer',
    access: linkHolder,
    input: none,
    output: z.object({
      askedBy: Name,
      tellerName: Name,
      language: Language,
      question: z.string().nullable(),
      readAloudUrl: z.url().nullable(),
      originalUrl: z.url().nullable(),
    }),
  },
  startAnswerUpload: { method: 'POST', path: '/answer/uploads', access: linkHolder, input: AudioType, output: Upload },
  answer: {
    method: 'POST',
    path: '/answer',
    access: { who: 'link_holder', evenIfUsed: true },
    input: z.object({ audioId: AudioId, aiAllowed: z.boolean() }),
    output: Done,
  },

  // Listening and replying
  seeThread: {
    method: 'GET',
    path: '/threads/:threadId',
    access: member('hear', 'thread'),
    input: z.object({ threadId: ThreadId }),
    output: Thread,
  },
  /** Everything in this thread is no longer new to this person. */
  markHeard: {
    method: 'PUT',
    path: '/threads/:threadId/heard',
    access: member('hear', 'thread'),
    input: z.object({ threadId: ThreadId }),
    output: Done,
  },
  play: {
    method: 'GET',
    path: '/turns/:turnId/audio',
    access: member('hear', 'turn'),
    input: z.object({ turnId: TurnId }),
    output: PlayLink,
  },
  confirmSpeaker: {
    method: 'POST',
    path: '/turns/:turnId/speaker',
    access: member('confirm_speaker', 'turn'),
    input: z.object({ turnId: TurnId }),
    output: Turn,
  },
  reply: {
    method: 'POST',
    path: '/threads/:threadId/turns',
    access: member('reply', 'thread'),
    input: z.object({ threadId: ThreadId, said: Said }),
    output: Turn,
  },
  deleteTurn: {
    method: 'DELETE',
    path: '/turns/:turnId',
    access: member('delete', 'turn'),
    input: z.object({ turnId: TurnId }),
    output: Done,
  },

  // Our Words
  keepWord: {
    method: 'POST',
    path: '/turns/:turnId/words',
    access: member('keep_word', 'turn'),
    input: z.object({ turnId: TurnId, word: z.int().min(0) }),
    output: KeptWord,
  },
  ourWords: {
    method: 'GET',
    path: '/circles/:circleId/words',
    access: member('see_circle', 'circle'),
    input: z.object({ circleId: CircleId }),
    output: z.object({ words: z.array(KeptWord) }),
  },

  // The shadow theatre
  seeShow: {
    method: 'GET',
    path: '/turns/:turnId/show',
    access: member('hear', 'turn'),
    input: z.object({ turnId: TurnId }),
    output: Show,
  },
  /** `keepScenes` are positions in what `seeShow` gives. The teller may only turn a show off, and that is final. */
  directShow: {
    method: 'PUT',
    path: '/turns/:turnId/show',
    access: member('direct_show', 'turn'),
    input: z.object({ turnId: TurnId, status: z.enum(['approved', 'off']), keepScenes: z.array(z.int().min(0)) }),
    output: Show,
  },

  // Consent
  setConsent: {
    method: 'PUT',
    path: '/consents/:kind',
    access: signedIn,
    input: z.object({ kind: z.enum(['ai_processing', 'voice_cloning']), granted: z.boolean() }),
    output: Done,
  },
})

export type Contract = typeof contract
export type EndpointName = keyof Contract
export type Input<K extends EndpointName> = z.output<Contract[K]['input']>
export type RequestInput<K extends EndpointName> = z.input<Contract[K]['input']>
export type Output<K extends EndpointName> = z.output<Contract[K]['output']>
