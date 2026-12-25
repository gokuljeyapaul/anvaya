import { en } from '../../copy/en'

interface TryAgainProps {
  onRetry?: () => void
}

export function TryAgain({ onRetry }: TryAgainProps) {
  const retry =
    onRetry ??
    (() => {
      window.location.reload()
    })
  return (
    <div className="state">
      <p className="state-heading">{en.states.tryAgain}</p>
      <p className="state-body">{en.states.tryAgainBody}</p>
      <button className="btn btn-secondary" onClick={retry}>
        {en.actions.retry}
      </button>
    </div>
  )
}
