import { z } from 'zod'
import { endpoints } from '../endpoint'
import { AudioId, CircleId, PersonId, ThreadId, TurnId } from '../ids'
import { AudioContentType, KeptWord, Language, Name, Show, Thread, Timestamp, Turn } from '../models'
import { linkHolder, signedIn, member, none, Done } from './parts'

const Upload = z.object({ audioId: AudioId, uploadUrl: z.url(), expiresAt: Timestamp })
const PlayLink = z.object({ url: z.url(), expiresAt: Timestamp })
const AudioType = z.object({ contentType: AudioContentType })
const Said = z.union([
  z.object({ kind: z.literal('text'), text: z.string().trim().min(1).max(1000) }),
  z.object({ kind: z.literal('audio'), audioId: AudioId }),
])

/** Asking, answering, listening, and what grows from a story. */
export const stories = endpoints({
  // Asking
  startUpload: { method: 'POST', path: '/uploads', access: signedIn, input: AudioType, output: Upload },
  /**
   * Only a core member may choose `withoutJoining`. Then `linkUrl` opens without signing in, but only for a
   * teller's first story. Otherwise it needs signing in, and `expiresAt` is null.
   */
  ask: {
    method: 'POST',
    path: '/circles/:circleId/threads',
    access: member('ask', 'circle'),
    input: z.object({ circleId: CircleId, tellerId: PersonId, question: Said, withoutJoining: z.boolean() }),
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
      /** Kept by the page, so that he can still send his recording from his account after joining. */
      threadId: ThreadId,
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
})
