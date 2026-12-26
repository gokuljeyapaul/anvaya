import type { MemberTag, Named, SafetyThing } from '@anvaya/shared'
import { useLanguage } from '../copy'
import { Link } from '../../../web-grey/src/router'

interface SomethingWrongProps {
  what: SafetyThing
  by: Named
  me: { id: string }
  /** Where a question and its story are on one page, so that nobody reports the wrong one. */
  says?: 'open' | 'openQuestion' | 'openStory'
}

/** Beside anything that somebody else shared. It has a page of its own, because the thing is gone for them afterwards. */
export function SomethingWrong({ what: { kind, id }, by, me, says = 'open' }: SomethingWrongProps) {
  const [{ words: copy, langs }] = useLanguage()
  if (by.personId === me.id) return null
  return (
    <Link to={reportOf({ kind, id })} className="word small" lang={langs.report[says]} data-step="report.open">
      {copy.report[says]}
    </Link>
  )
}

/** Of a circle, of somebody in it, or the title of a story. */
export function WrongName({ kind, id }: { kind: 'person' | 'circle' | 'thread'; id: string }) {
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

/** Of what somebody is called in one circle. */
export function WrongTag({ tag: { id } }: { tag: MemberTag }) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <Link to={reportOf({ kind: 'tag', id })} className="word small" lang={langs.tag.wrong} data-step="report.tag">
      {copy.tag.wrong}
    </Link>
  )
}

const reportOf = ({ kind, id }: { kind: SafetyThing['kind']; id: string }) =>
  `/report?${new URLSearchParams({ [kind]: id }).toString()}`
