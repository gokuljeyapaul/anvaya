import type { AudioId, ErrorCode, HelperReply, PersonId } from '@anvaya/shared'
import { MediaId, PendingId } from '@anvaya/shared'
import type { Can } from '../../access/can'
import type { DatabasePort } from '../../integrations/ports'
import type { Letters } from '../letters'
import type { MediaDoor } from '../media'
import type { Stories } from '../stories'
import { moveOn, NOTHING_WANTED } from './conversations'
import type { Conversation, Kind, Waiting } from './conversations'
import { calledAs, mayWriteTo, peopleOf, placesOf } from './people'
import type { Place } from './people'
import type { Replies } from './replies'

export interface SendingNeeds {
  db: DatabasePort
  can: Can
  media: Pick<MediaDoor, 'statusToSend'>
  letters: Pick<Letters, 'send'>
  stories: Pick<Stories, 'ask'>
}

type Told = Promise<HelperReply | ErrorCode>

/** From naming somebody to a yes. Every step looks again at who they may write to, as every tap does. */
export function createSending({ db, can, media, letters, stories, reply }: SendingNeeds & Pick<Replies, 'reply'>) {
  async function record(talk: Conversation, kind: Kind, place: Place): Told {
    const { personId: to, circleId } = place
    if (!(await moveOn(db, talk, { step: 'recording', kind, to, circleId }))) return 'not_found'
    return reply(talk.language, (say) => say.record(kind, calledAs(place)), { wants: 'recording' })
  }

  /** Null when they have gone from that circle. */
  async function nameOf(talk: Conversation, { to, circleId }: Waiting): Promise<string | null> {
    const places = await peopleOf(db, talk.personId)
    const place = places.find((one) => one.personId === to && one.circleId === circleId)
    return place ? calledAs(place) : null
  }

  type Asking = 'shallISend' | 'notClear' | 'tapToSend'
  async function shallI(talk: Conversation, waiting: Waiting, how: Asking, isAloud = true): Told {
    const to = await nameOf(talk, waiting)
    if (to === null) return 'not_found'
    const { kind, pendingId: id } = waiting
    return reply(talk.language, (say) => say[how](kind, to), { wants: 'yes', pending: { id, kind, to }, isAloud })
  }

  const deliver = ({ personId }: Conversation, { kind, to, circleId, recordingId }: Waiting) => {
    if (kind === 'question') {
      const question = { kind: 'audio' as const, audioId: recordingId as string as AudioId }
      return stories.ask(personId, { circleId, tellerId: to, question, withoutJoining: false })
    }
    const letter = { circleId, to: { personId: to }, text: null, mediaIds: [recordingId], sendAs: 'now' as const }
    return letters.send(personId, letter)
  }

  async function send(talk: Conversation, waiting: Waiting): Told {
    const { kind, circleId } = waiting
    const to = await nameOf(talk, waiting)
    const caller = { kind: 'member' as const, personId: talk.personId }
    const mayThey = await can(caller, kind === 'question' ? 'ask' : 'send_letter', { kind: 'circle', id: circleId })
    if (to === null || !mayThey) return 'not_found'
    // Taken before it is sent, so a second yes finds nothing.
    if (!(await moveOn(db, talk, NOTHING_WANTED))) return 'not_found'
    const sent = await deliver(talk, waiting).catch(async (error: unknown) => {
      // They can try again. If it was sent after all, its recording is in use and can't go twice.
      await moveOn(db, { ...talk, state: NOTHING_WANTED }, waiting)
      throw error
    })
    if (typeof sent === 'string') return sent
    if (sent === null || 'cityNeeded' in sent) return 'invalid_request'
    return reply(talk.language, (say) => say.sent(to))
  }

  return {
    /** They want to send something, and may have said to whom. */
    async begin(talk: Conversation, kind: Kind, name: string | null): Told {
      const named = name === null ? [] : placesOf(await peopleOf(db, talk.personId), name)
      const people = await mayWriteTo(db, talk.personId, named)
      const [only] = people
      if (!only || name === null) {
        if (named.length > 0) return 'said_not_them'
        if (!(await moveOn(db, talk, { step: 'words', kind }))) return 'not_found'
        return reply(talk.language, (say) => say.forWhom)
      }
      if (people.length === 1) return record(talk, kind, only)
      const offered = people.map(({ personId }) => personId)
      if (!(await moveOn(db, talk, { step: 'choice', kind, offered }))) return 'not_found'
      const choices = people.map((one) => ({
        personId: one.personId,
        name: calledAs(one),
        circleName: one.circleName,
      }))
      return reply(talk.language, (say) => say.which(name), { wants: 'choice', choices })
    },

    /** Only one of those they were asked about. */
    async choose(talk: Conversation, personId: PersonId): Told {
      if (talk.state.step !== 'choice' || !talk.state.offered.includes(personId)) return 'invalid_request'
      const places = (await peopleOf(db, talk.personId)).filter((one) => one.personId === personId)
      const [place] = await mayWriteTo(db, talk.personId, places)
      return place ? record(talk, talk.state.kind, place) : 'not_found'
    },

    /** Their recording, which nobody but them and whoever it is for ever hears. */
    async keep(talk: Conversation, audioId: AudioId): Told {
      if (talk.state.step !== 'recording') return 'invalid_request'
      const status = await media.statusToSend(talk.personId, audioId)
      if (status === null) return 'not_found'
      if (status !== 'ready') return status === 'waiting' ? 'still_working' : 'file_type_refused'
      const pendingId = PendingId.parse(crypto.randomUUID())
      const waiting: Waiting = { ...talk.state, step: 'yes', recordingId: MediaId.parse(audioId), pendingId }
      return (await moveOn(db, talk, waiting)) ? shallI(talk, waiting, 'shallISend') : 'not_found'
    },

    askAgain: (talk: Conversation, waiting: Waiting) => shallI(talk, waiting, 'notClear'),
    /** We listen no more today, but a tap needs no listening. */
    askForTap: (talk: Conversation, waiting: Waiting, isAloud: boolean) => shallI(talk, waiting, 'tapToSend', isAloud),

    /** Their own clear answer, about this very message. */
    async answer(talk: Conversation, pendingId: PendingId, isYes: boolean): Told {
      const { state } = talk
      if (state.step !== 'yes' || state.pendingId !== pendingId) return 'not_found'
      if (isYes) return send(talk, state)
      return (await moveOn(db, talk, NOTHING_WANTED)) ? reply(talk.language, (say) => say.notSent) : 'not_found'
    },
  }
}

export type Sending = ReturnType<typeof createSending>
