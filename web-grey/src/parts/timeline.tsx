import type { Circle, Media, PersonId, Post } from '@anvaya/shared'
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

/** One card, beside the day when it arrived. A gathering gets its card here too, once the backend has them. */
export function TimelineCard(seen: Seen) {
  const { entry, talk, isNew } = seen.item
  const card = cardOf(seen)
  if (!card) return null
  const { check, forChild } = entry.post ?? entry.letter ?? talk ?? { ...entry.memory, forChild: undefined }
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

function cardOf({ item: { entry, talk }, circle: { members }, me }: Seen): Card | null {
  const isMine = entry.from.personId === me
  const from = isMine ? null : (nameIn(members, entry.from) ?? en.somebody)
  const { post, letter, memory, turn } = entry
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
  if (turn && talk) return { to: `/threads/${talk.id}`, ...aboutTalk(talk, members, me) }
  return null
}

function aboutTalk(talk: NonNullable<TimelineItem['talk']>, members: Circle['members'], me: PersonId) {
  const from = talk.askedBy.personId === me ? null : (nameIn(members, talk.askedBy) ?? en.somebody)
  const to = nameIn(members, talk.teller) ?? en.somebody
  return {
    from: en.circle.asks(from, to),
    text: talk.title ?? talk.readAloud?.text ?? talk.question ?? en.circle.spoken,
    note: talk.waiting ? en.circle.waiting(to) : en.circle.answered,
  }
}

const aboutPost = ({ happened, media, changed }: Post) =>
  [happened && happenedOn(happened), filesOf(media), changed && en.thing.changed].filter(Boolean).join(' · ')

/** Such as "2 pictures · A voice". */
export function filesOf(media: Media[]): string {
  const kinds = [...new Set(media.map(({ kind }) => kind))]
  return kinds.map((kind) => en.thing.media[kind](media.filter((one) => one.kind === kind).length)).join(' · ')
}
