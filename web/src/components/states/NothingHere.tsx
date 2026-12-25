import { en } from '../../copy/en'

export function NothingHere() {
  return (
    <div className="state">
      <p className="state-heading">{en.states.nothingHere}</p>
      <p className="state-body">{en.states.nothingHereBody}</p>
      <a className="btn btn-secondary" href="/">
        {en.actions.back}
      </a>
    </div>
  )
}
