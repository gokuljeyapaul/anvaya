import type { Named, SafetyThing } from '@anvaya/shared'
import { useLanguage } from '../copy'
import { Link } from '../../../web-grey/src/router'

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
    <Link
      to={`/report?${new URLSearchParams({ [kind]: id }).toString()}`}
      className="word small"
      lang={langs.report.open}
      data-step="report.open"
    >
      {copy.report.open}
    </Link>
  )
}
