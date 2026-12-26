import type { Circle, Named, SafetyThing } from '@anvaya/shared'
import { useLanguage } from '../copy'
import { Link } from '../../../web-grey/src/router'
import { tagOf } from './tag'

interface SomethingWrongProps {
  what: SafetyThing
  by: Named
  me: { id: string }
}

/** Beside anything that somebody else shared. It has a page of its own, because the thing is gone for them afterwards. */
export function SomethingWrong({ what: { kind, id }, by, me }: SomethingWrongProps) {
  const [{ words: copy, langs }] = useLanguage()
  if (by.personId === me.id) return null
  return (
    <Link to={reportOf({ kind, id })} className="word small" lang={langs.report.open} data-step="report.open">
      {copy.report.open}
    </Link>
  )
}

/** Of a circle, or of somebody in it. */
export function WrongName({ kind, id }: { kind: 'person' | 'circle'; id: string }) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <Link
      to={reportOf({ kind, id })}
      className="word small"
      lang={langs.report.openName[kind]}
      data-step={`report.${kind}`}
    >
      {copy.report.openName[kind]}
    </Link>
  )
}

/** One of what others are called in this circle. */
export function WrongTag({ circle: { members }, me }: { circle: Circle; me: string }) {
  const [{ words: copy, langs }] = useLanguage()
  const others = members.flatMap(({ id, name, callName, tag }) =>
    tag && id !== me ? [{ name: callName ?? name, tag }] : [],
  )
  if (others.length === 0) return null
  return (
    <details className="fold">
      <summary lang={langs.tag.wrong} data-step="report.tags">
        {copy.tag.wrong}
      </summary>
      <div className="choices">
        {others.map(({ name, tag }) => (
          <Link key={tag.id} to={reportOf({ kind: 'tag', id: tag.id })} className="choice" data-step="report.tag">
            {`${name}: ${tagOf(tag, copy)}`}
          </Link>
        ))}
      </div>
    </details>
  )
}

const reportOf = ({ kind, id }: { kind: SafetyThing['kind']; id: string }) =>
  `/report?${new URLSearchParams({ [kind]: id }).toString()}`
