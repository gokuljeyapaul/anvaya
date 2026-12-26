import type { CircleId, Named } from '@anvaya/shared'
import type { ForOne } from '../../../web/src/flows'
import { useLanguage } from '../copy'

interface NotYetProps extends ForOne {
  circleName: (id: CircleId) => string | undefined
  /** What the one who shares it calls somebody. */
  callOf: (one: Named) => string | null | undefined
  sending: boolean
  allow: () => Promise<void>
  step: 'post.allow-child' | 'ask.allow-child'
}

/** Something for a child can't go to a circle yet. It says whose yes is missing, and takes their own. */
export function NotYet({ children, forChild, notAllowed, circleName, callOf, sending, allow, step }: NotYetProps) {
  const [{ words: copy, langs }] = useLanguage()
  const child = children.find(({ id }) => id === forChild)
  if (!child || notAllowed.length === 0) return null
  const { mine, other, instead, yes } = copy.notYet
  return (
    <div className="card outlined" lang={langs.notYet.instead}>
      {notAllowed.map(({ circleId, needsMyYes, waitsFor }) => {
        const circle = circleName(circleId) ?? ''
        const who = waitsFor.map((one) => callOf(one) ?? copy.somebody)
        return (
          <div key={circleId} className="col tight">
            {needsMyYes && <p>{mine({ name: child.name, circle })}</p>}
            {who.length > 0 && <p>{other({ circle, who })}</p>}
          </div>
        )
      })}
      <p className="small soft">{instead}</p>
      {notAllowed.some(({ needsMyYes }) => needsMyYes) && (
        <button className="big" disabled={sending} onClick={() => void allow()} data-step={step}>
          {yes}
        </button>
      )}
    </div>
  )
}
