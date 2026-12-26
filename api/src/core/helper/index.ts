import type {
  AudioId,
  ErrorCode,
  HelperConversationId,
  HelperItem,
  HelperReply,
  HelperTurn,
  Input,
  Output,
  PendingId,
  PersonId,
} from '@anvaya/shared'
import { mustStillBeHere } from '../../access/still-in'
import type { Understood } from '../../integrations/ports'
import { holdAiConsent } from '../consent'
import type { MediaDoor } from '../media'
import { clearAnswer } from './clear-yes'
import { end, endOnPhone, find, moveOn, NOTHING_WANTED, open } from './conversations'
import type { Conversation, Kind, Waiting } from './conversations'
import { newsOf } from './news'
import type { NewsNeeds } from './news'
import { nameAlone, namesOf, peopleOf, placesOf } from './people'
import { createReplies } from './replies'
import type { RepliesNeeds } from './replies'
import { createSending } from './sending'
import type { SendingNeeds } from './sending'
import { clearEnded, createShare } from './share'
import type { ShareNeeds } from './share'

export { forgetConversationsOf } from './conversations'
export { forgetShareOf, HELPER_DAILY_MAX } from './share'

export interface HelperNeeds extends RepliesNeeds, SendingNeeds, NewsNeeds, ShareNeeds {
  media: SendingNeeds['media'] & Pick<MediaDoor, 'takeClip'>
  letters: SendingNeeds['letters'] & NewsNeeds['letters']
  stories: SendingNeeds['stories'] & NewsNeeds['stories']
}

/** Who is talking, and on which phone. */
export interface Talker {
  personId: PersonId
  sessionToken: string
}
type Told = Promise<HelperReply | ErrorCode>

const LASTS_MS = 10 * 60 * 1000
/** How many it reads out. The screen shows them all. */
const MOST_SAID = 3
const NOT_UNDERSTOOD: Understood = { want: 'unclear', name: null }

/**
 * Does a few things for someone who finds screens hard, exactly as if they had tapped them. The model only picks one of
 * them and perhaps a name: it never sees a message, and never decides that one may be sent. Owns: helper_conversation, helper_day.
 */
export function createHelper(needs: HelperNeeds) {
  const { db, can, aiFor, media, now } = needs
  const { attempt, reply } = createReplies(needs)
  const sending = createSending({ ...needs, reply })
  const share = createShare(needs)
  const findNow = (talker: Talker, id: HelperConversationId) => find(db, { ...talker, id, now: now() })

  /** It may be gone because their account closed meanwhile. Then they are told to sign in. */
  async function gone(personId: PersonId): Promise<'not_found'> {
    await mustStillBeHere(db, personId)
    return 'not_found'
  }

  /** Nobody could listen or think. That is also so once they closed their account or said no to AI meanwhile. */
  async function unavailable(talker: Talker, id: HelperConversationId): Promise<'not_found' | 'helper_unavailable'> {
    return (await findNow(talker, id)) ? 'helper_unavailable' : gone(talker.personId)
  }

  async function tell(talker: Talker, { conversationId, turn }: Input<'tellHelper'>): Told {
    const talk = await findNow(talker, conversationId)
    if (!talk) return 'not_found'
    if (turn.kind === 'said') return heard(talker, talk, turn)
    if (turn.kind === 'recording') return sending.keep(talk, turn.audioId)
    if (turn.kind === 'choice') return sending.choose(talk, turn.personId)
    return sending.answer(talk, turn.pendingId, turn.yes)
  }

  async function heard(talker: Talker, talk: Conversation, turn: Extract<HelperTurn, { kind: 'said' }>): Told {
    const ai = aiFor?.(talk.personId)
    if (!ai) return 'helper_unavailable'
    const audio = await soundIn(talk, turn.audioId)
    if (typeof audio === 'string') return audio
    const left = await share.say(talk.personId)
    if (left !== 'left') return untilTomorrow(talk, left === 'just_used_up')

    const { language } = talk
    const names = namesOf(await peopleOf(db, talk.personId))
    const said = await attempt('hear', () => ai.hear({ audio, language, names }))
    if (said === null) return unavailable(talker, talk.id)
    // They may have ended it, or said no to AI, while we listened.
    const current = await findNow(talker, talk.id)
    if (!current) return 'not_found'
    if (current.state.step === 'yes') return decide(current, current.state, { said, about: turn.pendingId })
    const understood =
      withoutAsking(current, said, names) ??
      (await attempt('understand', () => ai.understand({ said, language, names })))
    return understood ? act(current, understood, names) : unavailable(talker, talk.id)
  }

  /** Their share of the day is used up. Nothing they say is listened to, and nothing that waits is lost. */
  async function untilTomorrow(talk: Conversation, isAloud: boolean): Told {
    if (talk.state.step === 'yes') return sending.askForTap(talk, talk.state, isAloud)
    return reply(talk, (say) => say.tomorrow, { wants: 'nothing', isAloud })
  }

  /** What waits to be sent is for somebody else, and is never listened to. */
  async function soundIn({ personId, state }: Conversation, audioId: AudioId): Promise<Blob | ErrorCode> {
    if (state.step === 'yes' && state.recordingId === (audioId as string)) return 'not_found'
    return (await media.takeClip(personId, audioId)) ?? 'not_found'
  }

  /** While something waits for a yes, nothing else is listened for, and no model is asked. */
  function decide(
    talk: Conversation,
    waiting: Waiting,
    { said, about }: { said: string; about: PendingId | null },
  ): Told {
    const answer = about === waiting.pendingId ? clearAnswer(said, talk.language) : null
    return answer === null ? sending.askAgain(talk, waiting) : sending.answer(talk, waiting.pendingId, answer === 'yes')
  }

  async function act(talk: Conversation, { want, name: named, isBeyondIt }: Understood, names: string[]): Told {
    const name = named !== null && names.includes(named) ? named : null
    const kind = kindToSend(talk, want, name)
    if (kind) return sending.begin(talk, kind, name)
    if (!(await moveOn(db, talk, NOTHING_WANTED))) return 'not_found'
    const way = WAYS.get(want)
    if (way) return way(talk, name)
    return reply(talk, (say) => (isBeyondIt ? say.cannot : say.notUnderstood))
  }

  /** With what `kindToSend` knows, this is all there is. Whatever else a model says changes nothing. */
  const WAYS = new Map<string, (talk: Conversation, name: string | null) => Promise<HelperReply>>([
    ['news', tellNews],
    ['play', play],
    ['stop', stop],
  ])

  async function stop(talk: Conversation): Promise<HelperReply> {
    await end(db, talk.id)
    return reply(talk, (say) => say.goodbye, { wants: 'nothing' })
  }

  async function tellNews(talk: Conversation): Promise<HelperReply> {
    const news = await newsOf(needs, talk.personId)
    if (news.length === 0) return reply(talk, (say) => say.noNews)
    const first = news.slice(0, MOST_SAID)
    return reply(
      talk,
      (say) =>
        say.news(
          news.length,
          first.map(({ kind, from }) => say.item(kind, from)),
        ),
      { news },
    )
  }

  /** The newest that is new to them, from whoever they named. The page plays it as it always does. */
  async function play(talk: Conversation, name: string | null): Promise<HelperReply> {
    const { personId } = talk
    const names = name === null ? null : namesOf(placesOf(await peopleOf(db, personId), name))
    const news = await newsOf(needs, personId)
    const item = news.find(({ from }) => names === null || (from !== null && names.includes(from)))
    if (!item || !(await mayOpen(personId, item))) {
      return reply(talk, (say) => (name === null ? say.noNews : say.nothingFrom(name)))
    }
    return reply(talk, (say) => say.opens(say.item(item.kind, item.from)), { open: item })
  }

  const mayOpen = (personId: PersonId, { kind, id }: HelperItem) =>
    kind === 'letter'
      ? can({ kind: 'member', personId }, 'see_letter', { kind: 'letter', id })
      : can({ kind: 'member', personId }, 'hear', { kind: 'turn', id })

  return {
    async isThereFor(personId: PersonId): Promise<boolean> {
      return aiFor !== null && (await holdAiConsent(db, personId))
    },

    async start({ personId, sessionToken }: Talker): Promise<Output<'startHelper'> | ErrorCode> {
      if (!aiFor) return 'helper_unavailable'
      const endsAt = new Date(now().getTime() + LASTS_MS)
      const id = await db.transaction(async (tx) => {
        await mustStillBeHere(tx, personId)
        return (await holdAiConsent(tx, personId)) ? open(tx, { personId, sessionToken, endsAt }) : null
      })
      if (id === null) return 'ai_not_allowed'
      const talk = await findNow({ personId, sessionToken }, id)
      if (!talk) return gone(personId)
      const isAloud = await share.open(personId)
      return {
        conversationId: id,
        endsAt: endsAt.toISOString(),
        ...(await reply(talk, (say) => say.hello, { isAloud })),
      }
    },

    async tell(talker: Talker, input: Input<'tellHelper'>): Told {
      const told = await tell(talker, input)
      return told === 'not_found' ? gone(talker.personId) : told
    },

    /** The same answer when it isn't theirs as when it is over already. */
    async end(talker: Talker, id: HelperConversationId): Promise<'ended' | 'not_found'> {
      const talk = await findNow(talker, id)
      if (!talk) return 'not_found'
      await end(db, talk.id)
      return 'ended'
    },

    endOnPhone: (sessionToken: string) => endOnPhone(db, sessionToken),
    clearEnded: () => clearEnded(db, now()),
  }
}

export type Helper = ReturnType<typeof createHelper>

/** What needs no model: silence, and only a name when we have just asked who it is for. Null for anything else. */
function withoutAsking({ state }: Conversation, said: string, names: string[]): Understood | null {
  if (said === '') return NOT_UNDERSTOOD
  const name = state.step === 'words' && state.kind ? nameAlone(said, names) : null
  return name === null ? null : { ...NOT_UNDERSTOOD, name }
}

/** Null when they want to send nothing. */
function kindToSend({ state }: Conversation, want: string, name: string | null): Kind | null {
  if (want === 'message') return 'letter'
  if (want === 'ask') return 'question'
  // Asked for whom, they said only a name.
  return want === 'unclear' && name !== null && state.step === 'words' ? state.kind : null
}
