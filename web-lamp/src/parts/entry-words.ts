import type { Circle, Entry, GatheringCard, Letter, Media, Named, PersonId, Post, ThreadId } from '@anvaya/shared'
import { nameIn } from '../../../web/src/flows'
import type { TimelineItem } from '../../../web/src/flows'
import { happenedOn } from '../../../web-grey/src/dates'
import type { Said } from '../copy'
import { kindOfLatest } from './latest'

interface Card {
  to: string
  from: string
  text: string | null
  note: string
}
export interface Seen {
  item: TimelineItem
  /** For what they call each other. */
  circle: Pick<Circle, 'members'>
  me: PersonId
}

export const checkOf = ({ post, letter, memory, gathering }: Entry) =>
  post ?? letter ?? { check: memory?.check, forChild: gathering?.forChild }

export function cardOf({ item: { entry }, circle: { members }, me }: Seen, copy: Said, tag: string): Card | null {
  const isMine = entry.from.personId === me
  const from = isMine ? null : (nameIn(members, entry.from) ?? copy.somebody)
  const { post, letter, memory, turn, gathering } = entry
  if (post)
    return { to: `/posts/${post.id}`, from: from ?? copy.thing.you, text: post.text, note: aboutPost(post, copy, tag) }
  if (letter) return { to: `/letters/${letter.id}`, ...aboutLetter(letter, from, copy) }
  if (memory) return { to: `/memories/${memory.id}`, ...aboutMemory(memory, from, copy, tag) }
  if (turn && gathering)
    return { to: `/threads/${turn.threadId}`, ...aboutGathering(gathering, turn.threadId, members, me, copy) }
  return null
}

const aboutLetter = ({ text, media }: Letter, from: string | null, { thing }: Said) => ({
  from: from === null ? thing.yourLetter : thing.letterFrom({ name: from }),
  text,
  note: filesOf(media, thing),
})

type MemoryCard = NonNullable<Entry['memory']>
const aboutMemory = ({ title, happened }: MemoryCard, from: string | null, { thing }: Said, tag: string) => ({
  from: from === null ? thing.yourMemory : thing.memoryBy({ name: from }),
  text: title,
  note: happened ? happenedOn(happened, tag) : '',
})

function aboutGathering(card: GatheringCard, first: ThreadId, members: Circle['members'], me: PersonId, copy: Said) {
  const nameOf = (who: Named) => nameIn(members, who) ?? copy.somebody
  const { askedBy, teller, title, question, waitingFor, sides, latest } = card
  const to = nameOf(teller)
  const waitsForMe = waitingFor.some((one) => one.teller.personId === me)
  const waits = waitsForMe
    ? [copy.gathering.waitsForYou({ name: nameOf(askedBy) })]
    : waitingFor.map((one) => copy.gathering.waitingFor({ name: nameOf(one.teller) }))
  const isMine = latest.from.personId === me
  const said = isMine ? null : copy.gathering.latest[kindOfLatest(card, first)]({ name: nameOf(latest.from) })
  return {
    from: askedBy.personId === me ? copy.listen.youAsked({ to }) : copy.listen.asks({ from: nameOf(askedBy), to }),
    text: title ?? question ?? copy.circle.spoken,
    note: [...waits, said, sides > 0 && copy.gathering.sides({ count: sides })].filter(Boolean).join(' · '),
  }
}

export const aboutPost = ({ happened, media, changed }: Post, copy: Said, tag: string) =>
  [happened && happenedOn(happened, tag), filesOf(media, copy.thing), changed && copy.thing.changed]
    .filter(Boolean)
    .join(' · ')

/** Such as "2 pictures · A voice". */
function filesOf(media: Media[], thing: Said['thing']): string {
  const kinds = [...new Set(media.map(({ kind }) => kind))]
  return kinds.map((kind) => thing.media[kind]({ count: media.filter((one) => one.kind === kind).length })).join(' · ')
}
