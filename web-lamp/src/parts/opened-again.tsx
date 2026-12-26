import { Link } from '../../../web-grey/src/router'
import { useLanguage } from '../copy'

/** Somebody else may have been in their account, and may have added a way in. So it comes before everything else. */
export function OpenedAgain({ at }: { at: string | undefined }) {
  const [{ words: copy, langs }] = useLanguage()
  if (at === undefined) return null
  const { title, text, look } = copy.openedAgain
  return (
    <Link to="/me/ways-in" className="stack tight opened-again" lang={langs.openedAgain.title} data-step="home.ways-in">
      <b>{title}</b>
      <span>{text}</span>
      <span className="word">{look}</span>
    </Link>
  )
}
