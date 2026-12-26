import { z } from 'zod'
import { endpoints } from '../endpoint'
import { AudioId, ChildId, CircleId, GatheringId, PersonId, SendId, ThreadId, TurnId, WordId } from '../ids'
import {
  AudioContentType,
  canBeKept,
  ForChild,
  KeptWord,
  Language,
  Name,
  NewsItem,
  Show,
  Thread,
  ThreadCard,
  Timestamp,
  Title,
  Turn,
} from '../models'
import { linkHolder, listOf, signedIn, member, none, Only, Paging, Position, Done } from './parts'

const Upload = z.object({ audioId: AudioId, uploadUrl: z.url(), expiresAt: Timestamp })
const PlayLink = z.object({ url: z.url(), expiresAt: Timestamp })
/** `bytes` is exactly how big it is: the address takes nothing else. */
const NewRecording = z.object({ contentType: AudioContentType, bytes: z.int().min(1) })
/** More than any show has. */
const MOST_SCENES = 50
export const Said = z.union([
  z.object({ kind: z.literal('text'), text: z.string().trim().min(1).max(1000).refine(canBeKept) }),
  z.object({ kind: z.literal('audio'), audioId: AudioId }),
])
/** `linkUrl` opens without signing in only until `expiresAt`. Without that, it needs signing in. */
export const AskedThread = z.object({ thread: Thread, linkUrl: z.url(), expiresAt: Timestamp.nullable() })

/** Asking, answering, listening, and what grows from a story. */
export const stories = endpoints({
  // Asking
  startUpload: {
    method: 'POST',
    path: '/recordings',
    summary: 'Get an address to send a recording to',
    tag: 'Stories',
    statuses: [201],
    access: signedIn,
    input: NewRecording,
    output: Upload,
  },
  /**
   * Only a core member may choose `withoutJoining`. Then `linkUrl` opens without signing in, but only for a
   * teller's first story. Otherwise it needs signing in, and `expiresAt` is null.
   */
  ask: {
    method: 'POST',
    path: '/circles/:circleId/threads',
    summary: 'Ask somebody in a circle a question',
    tag: 'Stories',
    statuses: [201, 200],
    made: { at: '/threads/:threadId', from: 'thread.id' },
    access: member('ask', 'circle'),
    input: z
      .object({
        circleId: CircleId,
        tellerId: PersonId,
        question: Said,
        withoutJoining: z.boolean(),
        /** Their own child, whom they ask it for. They stay the one who asks. */
        forChildId: ChildId.optional(),
        /** A further question in there. Only whoever began it can. */
        gatheringId: GatheringId.optional(),
        /** The thread that made them ask. The new one remembers it, and is a gathering of its own. */
        startedFrom: ThreadId.optional(),
        /** The same thing sent again under the same id gives back the first, with 200. */
        sendId: SendId.optional(),
      })
      .refine(({ gatheringId, startedFrom }) => gatheringId === undefined || startedFrom === undefined),
    output: AskedThread,
  },
  /** Those with something in them that this person may hear, the last one asked first. */
  seeThreads: {
    method: 'GET',
    path: '/circles/:circleId/threads',
    summary: 'See the questions of a circle, or only those that wait for a story',
    tag: 'Stories',
    statuses: [200],
    access: member('see_circle', 'circle'),
    input: Paging.extend({ circleId: CircleId, waiting: Only }),
    output: listOf(ThreadCard),
  },
  cancelLink: {
    method: 'DELETE',
    path: '/threads/:threadId/link',
    summary: 'Cancel the private link to a question',
    tag: 'Stories',
    statuses: [204],
    access: member('cancel_link', 'thread'),
    input: z.object({ threadId: ThreadId }),
    output: Done,
  },

  // Answering with a private link, without signing in
  seeQuestion: {
    method: 'GET',
    path: '/question',
    summary: 'See the question behind a private link',
    tag: 'Private link',
    statuses: [200],
    access: linkHolder,
    input: none,
    output: z.object({
      /** Kept by the page, so that he can still send his recording from his account after joining. */
      threadId: ThreadId,
      askedBy: Name,
      forChild: ForChild.optional(),
      tellerName: Name,
      language: Language,
      question: z.string().nullable(),
      readAloudUrl: z.url().nullable(),
      originalUrl: z.url().nullable(),
    }),
  },
  startAnswerUpload: {
    method: 'POST',
    path: '/question/recordings',
    summary: 'Get an address to send the answer to',
    tag: 'Private link',
    statuses: [201],
    access: linkHolder,
    input: NewRecording,
    output: Upload,
  },
  answer: {
    method: 'PUT',
    path: '/question/answer',
    summary: 'Answer the question behind a private link',
    tag: 'Private link',
    statuses: [204],
    access: { who: 'link_holder', evenIfUsed: true },
    input: z.object({ audioId: AudioId, aiAllowed: z.boolean() }),
    output: Done,
  },

  // Listening and replying
  seeThread: {
    method: 'GET',
    path: '/threads/:threadId',
    summary: 'See a question, its story and the replies',
    tag: 'Stories',
    statuses: [200],
    access: member('hear', 'thread'),
    input: z.object({ threadId: ThreadId }),
    output: Thread,
  },
  /**
   * For the two people talking. Null takes the title away. `changedAt` says which one they saw, and it is `look_again`
   * when that isn't the last that they could see.
   */
  renameThread: {
    method: 'PATCH',
    path: '/threads/:threadId',
    summary: 'Give a conversation a title, or take it away',
    tag: 'Stories',
    statuses: [200],
    access: member('rename_thread', 'thread'),
    input: z.object({ threadId: ThreadId, title: Title.nullable(), changedAt: Timestamp }),
    output: Thread,
  },
  /** What others said that they may hear and haven't yet, the last to reach them first. */
  seeNews: {
    method: 'GET',
    path: '/me/news',
    summary: `See what you haven't heard yet`,
    tag: 'Stories',
    statuses: [200],
    access: signedIn,
    input: Paging,
    output: listOf(NewsItem),
  },
  /** This turn, and what reached them before it, is no longer new. `turnId` is the last one the screen showed them. */
  markHeard: {
    method: 'PUT',
    path: '/me/news/:threadId',
    summary: 'Say how far you have heard a thread',
    tag: 'Stories',
    statuses: [204],
    access: member('hear', 'thread'),
    input: z.object({ threadId: ThreadId, turnId: TurnId }),
    output: Done,
  },
  play: {
    method: 'GET',
    path: '/turns/:turnId/recording',
    summary: 'Get a short-lived link to a recording',
    tag: 'Stories',
    statuses: [200],
    access: member('hear', 'turn'),
    input: z.object({ turnId: TurnId }),
    output: PlayLink,
  },
  confirmSpeaker: {
    method: 'PUT',
    path: '/turns/:turnId/speaker-confirmation',
    summary: 'Say that a story was really told by them',
    tag: 'Stories',
    statuses: [200],
    access: member('confirm_speaker', 'turn'),
    input: z.object({ turnId: TurnId }),
    output: Turn,
  },
  reply: {
    method: 'POST',
    path: '/threads/:threadId/turns',
    summary: 'Tell a story or reply, spoken or written',
    tag: 'Stories',
    statuses: [201, 200],
    access: member('reply', 'thread'),
    input: z.object({ threadId: ThreadId, said: Said }),
    output: Turn,
  },
  /** What they told, or a question of theirs that nobody else can see yet. */
  deleteTurn: {
    method: 'DELETE',
    path: '/turns/:turnId',
    summary: 'Delete something you told, or stop a question that still waits',
    tag: 'Stories',
    statuses: [204],
    access: member('delete', 'turn'),
    input: z.object({ turnId: TurnId }),
    output: Done,
  },

  // Our Words
  keepWord: {
    method: 'POST',
    path: '/turns/:turnId/words',
    summary: 'Keep a word from a story',
    tag: 'Words and shows',
    statuses: [201, 200],
    access: member('keep_word', 'turn'),
    input: z.object({ turnId: TurnId, word: Position }),
    output: KeptWord,
  },
  /** From their own side only. It stays while anybody else keeps it. */
  letWordGo: {
    method: 'DELETE',
    path: '/words/:wordId',
    summary: 'Stop keeping a word',
    tag: 'Words and shows',
    statuses: [204],
    access: member('let_word_go', 'word'),
    input: z.object({ wordId: WordId }),
    output: Done,
  },
  ourWords: {
    method: 'GET',
    path: '/circles/:circleId/words',
    summary: 'See every word a circle has kept',
    tag: 'Words and shows',
    statuses: [200],
    access: member('see_circle', 'circle'),
    input: z.object({ circleId: CircleId }),
    output: listOf(KeptWord),
  },

  // The shadow theatre
  seeShow: {
    method: 'GET',
    path: '/turns/:turnId/show',
    summary: 'See the shadow show made from a story',
    tag: 'Words and shows',
    statuses: [200],
    access: member('hear', 'turn'),
    input: z.object({ turnId: TurnId }),
    output: Show,
  },
  /** `keepScenes` are positions in what `seeShow` gives. The teller may only turn a show off, and that is final. */
  directShow: {
    method: 'PUT',
    path: '/turns/:turnId/show',
    summary: 'Choose the scenes of a show, or turn it off',
    tag: 'Words and shows',
    statuses: [200],
    access: member('direct_show', 'turn'),
    input: z.object({
      turnId: TurnId,
      status: z.enum(['approved', 'off']),
      keepScenes: z.array(Position).max(MOST_SCENES),
    }),
    output: Show,
  },
})
