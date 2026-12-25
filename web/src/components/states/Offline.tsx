import { en } from '../../copy/en'

interface OfflineProps {
  onRetry?: () => void
}

export function Offline({ onRetry }: OfflineProps) {
  return (
    <div className="state">
      <p className="state-heading">{en.states.offline}</p>
      <p className="state-body">{en.states.offlineBody}</p>
      {onRetry && (
        <button className="btn btn-secondary" onClick={onRetry}>
          {en.actions.retry}
        </button>
      )}
    </div>
  )
}
