import type { Circle, Entry, GatheringCard, Media, Named, PersonId, Post } from '@anvaya/shared'
import { nameIn } from '../../../web/src/flows'
import type { TimelineItem } from '../../../web/src/flows'
import { en } from '../copy/en'
import { arrived, happenedOn } from '../dates'
import { Link } from '../router'
import { CheckNote } from './check-note'
import { Face } from './face'

interface Card {
  to: string
  from: string
  text: string | null
  note: string
}
interface Seen {
  item: TimelineItem
  circle: Circle
  me: PersonId
}

/** One card, beside the day when it arrived. */
export function TimelineCard(seen: Seen) {
  const { entry, isNew } = seen.item
  const card = cardOf(seen)
  if (!card) return null
  const { check, forChild } = checkOf(entry)
  return (
    <li className="entry">
      <span className="when">{arrived(entry.arrivedAt, en.dates)}</span>
      <div className="col">
        <Link to={card.to} className="card" data-step="circle.card">
          <span className="row">
            <Face name={entry.from.name ?? '?'} size="small-face" />
            <span className="grow small soft">
              {card.from}
              {forChild && ` · ${en.forChild(forChild.name)}`}
            </span>
            {isNew && <b className="small">{en.circle.new}</b>}
          </span>
          {card.text && <span className="quote short">{card.text}</span>}
          {card.note && <span className="small soft">{card.note}</span>}
        </Link>
        <CheckNote check={check} words={en.check} forChild={forChild !== undefined} />
      </div>
    </li>
  )
}

const checkOf = ({ post, letter, memory, gathering }: Entry) =>
  post ?? letter ?? { check: memory?.check, forChild: gathering?.forChild }

function cardOf({ item: { entry }, circle: { members }, me }: Seen): Card | null {
  const isMine = entry.from.personId === me
  const from = isMine ? null : (nameIn(members, entry.from) ?? en.somebody)
  const { post, letter, memory, turn, gathering } = entry
  if (post) return { to: `/posts/${post.id}`, from: from ?? en.thing.you, text: post.text, note: aboutPost(post) }
  if (letter)
    return {
      to: `/letters/${letter.id}`,
      from: en.thing.letterFrom(from),
      text: letter.text,
      note: filesOf(letter.media),
    }
  if (memory) {
    const note = memory.happened ? happenedOn(memory.happened) : ''
    return { to: `/memories/${memory.id}`, from: en.thing.memoryBy(from), text: memory.title, note }
  }
  if (turn && gathering) return { to: `/threads/${turn.threadId}`, ...aboutGathering(gathering, members, me) }
  return null
}

function aboutGathering(card: GatheringCard, members: Circle['members'], me: PersonId) {
  const nameOf = (who: Named) => nameIn(members, who) ?? en.somebody
  const { askedBy, teller, title, question, waitingFor, sides, latest } = card
  const waitsForMe = waitingFor.some((one) => one.teller.personId === me)
  const waits = waitsForMe
    ? [en.gathering.waitsForYou(nameOf(askedBy))]
    : waitingFor.map((one) => en.gathering.waitingFor(nameOf(one.teller)))
  const said = latest.from.personId === me ? null : en.gathering.latest[latest.kind](nameOf(latest.from))
  return {
    from: en.circle.asks(askedBy.personId === me ? null : nameOf(askedBy), nameOf(teller)),
    text: title ?? question ?? en.circle.spoken,
    note: [...waits, said, sides > 0 && en.gathering.sides(sides)].filter(Boolean).join(' · '),
  }
}

const aboutPost = ({ happened, media, changed }: Post) =>
  [happened && happenedOn(happened), filesOf(media), changed && en.thing.changed].filter(Boolean).join(' · ')

/** Such as "2 pictures · A voice". */
export function filesOf(media: Media[]): string {
  const kinds = [...new Set(media.map(({ kind }) => kind))]
  return kinds.map((kind) => en.thing.media[kind](media.filter((one) => one.kind === kind).length)).join(' · ')
}
