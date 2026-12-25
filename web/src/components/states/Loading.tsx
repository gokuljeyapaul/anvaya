import { en } from '../../copy/en'

export function Loading() {
  return (
    <div className="state" role="status" aria-label={en.states.loadingLabel}>
      <div className="loading-dots" aria-hidden="true">
        <span className="loading-dot" />
        <span className="loading-dot" />
        <span className="loading-dot" />
      </div>
      <p className="state-body">{en.states.loading}</p>
    </div>
  )
}
