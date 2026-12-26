import { useWords } from '../copy'
import { Page } from './page'

/** For an address that isn't there. Until the owner has seen the first look, also for the screens that aren't built yet. */
export function NotBuilt() {
  const copy = useWords()
  return (
    <Page title={copy.trouble.not_found.title} back="/" quiet>
      <p>{copy.trouble.not_found.text}</p>
    </Page>
  )
}
