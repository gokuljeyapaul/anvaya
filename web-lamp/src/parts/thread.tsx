import type { ReactNode } from 'react'
import { arrived } from '../../../web-grey/src/dates'
import { Link } from '../../../web-grey/src/router'
import { useLanguage } from '../copy'
import { Puppet } from '../puppets/puppet'
import { figureFrom } from '../puppets/who'
import { CheckNote } from './check-note'
import { cardOf, checkOf } from './entry-words'
import type { Seen } from './entry-words'

const yearOf = ({ item }: Seen) => new Date(item.entry.arrivedAt).getFullYear()

/** Everything that happened hangs on one thread, and whoever told it stands on it. */
export function Thread({ all }: { all: Seen[] }) {
  return (
    <ol className="thread">
      {all.flatMap((seen, n) => {
        const before = all[n - 1]
        const isOlderYear = before !== undefined && yearOf(before) !== yearOf(seen)
        const { id } = seen.item.entry
        return [
          isOlderYear && (
            <li key={`before ${id}`} className="year">
              {yearOf(seen)}
            </li>
          ),
          <OnTheThread key={id} seen={seen} />,
        ]
      })}
    </ol>
  )
}

function OnTheThread({ seen }: { seen: Seen }) {
  const [{ words: copy, tag }] = useLanguage()
  const { entry, isNew } = seen.item
  const card = cardOf(seen, copy, tag)
  if (!card) return null
  const { check, forChild } = checkOf(entry)
  return (
    <li>
      <Puppet figure={figureFrom(seen.circle.members, entry.gathering?.teller ?? entry.from)} />
      <Opened to={card.to} isNew={isNew} note={<CheckNote check={check} forChild={forChild !== undefined} />}>
        <span className="when">
          {arrived(entry.arrivedAt, copy.dates, tag)} · {card.from}
          {forChild && ` · ${copy.forChild({ name: forChild.name })}`}
        </span>
        {card.text && <span className="what">{card.text}</span>}
        {card.note && <span className="soft">{card.note}</span>}
      </Opened>
    </li>
  )
}

interface OpenedProps {
  to: string
  isNew: boolean
  note: ReactNode
  children: ReactNode
}
function Opened({ to, isNew, note, children }: OpenedProps) {
  const [{ words: copy }] = useLanguage()
  return (
    <div className="grow">
      <Link to={to} data-step="circle.card">
        {isNew && <b className="new">{copy.circle.new}</b>}
        {children}
      </Link>
      {note}
    </div>
  )
}
