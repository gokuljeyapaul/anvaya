import type { More } from '../../../web/src/flows'
import { useWords } from '../copy'

/** What came before, for as long as there is something. */
export function Older({ more, show }: { more: More; show: () => void }) {
  const copy = useWords()
  if (more === 'none') return null
  const isLoading = more === 'loading'
  return (
    <>
      <p role="alert">{more === 'failed' && copy.circle.olderFailed}</p>
      <button className="press other" disabled={isLoading} onClick={show} data-step="circle.older">
        {isLoading ? copy.circle.loadingOlder : copy.circle.older}
      </button>
    </>
  )
}
