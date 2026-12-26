import type { ReactNode } from 'react'
import { arrived } from '../../../web-grey/src/dates'
import { useLanguage } from '../copy'
import { Puppet } from '../puppets/puppet'
import { figureFrom } from '../puppets/who'
import { CheckNote } from './check-note'
import { cardOf, checkOf } from './entry-words'
import type { Seen } from './entry-words'
import { LinkBeside } from './link-beside'

const yearOf = ({ item }: Seen) => new Date(item.entry.arrivedAt).getFullYear()

interface OnThread extends Seen {
  /** Said beside it, when that isn't the day it arrived. */
  when?: string
  /** Who has it, on somebody's own timeline. */
  who?: ReactNode
}

/** Everything that happened hangs on one thread, and whoever told it stands on it. */
export function Thread({ all }: { all: OnThread[] }) {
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

function OnTheThread({ seen }: { seen: OnThread }) {
  const [{ words: copy, tag }] = useLanguage()
  const { entry, isNew } = seen.item
  const card = cardOf(seen, copy, tag)
  if (!card) return null
  const { check, forChild } = checkOf(entry)
  return (
    <li>
      <Puppet figure={figureFrom(seen.circle.members, entry.gathering?.teller ?? entry.from)} />
      <div className="grow">
        <LinkBeside to={card.to} data-step="circle.card">
          {isNew && <b className="new">{copy.circle.new}</b>}
          <span className="when">
            {[
              seen.when ?? arrived(entry.arrivedAt, copy.dates, tag),
              card.from,
              forChild && copy.forChild({ name: forChild.name }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {card.text && <span className="what">{card.text}</span>}
          {card.note && <span className="soft">{card.note}</span>}
          {seen.who}
        </LinkBeside>
        <CheckNote check={check} forChild={forChild !== undefined} />
      </div>
    </li>
  )
}
