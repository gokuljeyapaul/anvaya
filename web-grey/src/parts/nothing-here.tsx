import { useWords } from '../copy'
import { Page } from './page'

/** For an address that isn't there, and for /admin, which may never look any different to a stranger. */
export function NothingHere() {
  const copy = useWords()
  return (
    <Page title={copy.trouble.not_found.title} back="/">
      <p className="soft">{copy.trouble.not_found.text}</p>
    </Page>
  )
}
