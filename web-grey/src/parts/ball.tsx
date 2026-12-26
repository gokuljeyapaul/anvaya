import type { Circle, PersonId } from '@anvaya/shared'
import { useWords } from '../copy'
import { initialOf } from './face'

/** A circle, with the first letters of who is in it. */
export function Ball({ circle, me, hasNews }: { circle: Circle; me: PersonId; hasNews: boolean }) {
  const copy = useWords()
  const others = circle.members.filter(({ id }) => id !== me)
  return (
    <span className="ball">
      {(others.length > 0 ? others : circle.members).slice(0, 3).map(({ id, name, callName }) => (
        <span key={id} aria-hidden="true">
          {initialOf(callName ?? name)}
        </span>
      ))}
      {hasNews && (
        <i className="dot">
          <span className="unseen">{copy.home.hasNews}</span>
        </i>
      )}
    </span>
  )
}
