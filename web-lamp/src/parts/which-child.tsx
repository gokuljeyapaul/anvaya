import type { ChildId } from '@anvaya/shared'
import type { ForOne } from '../../../web/src/flows'
import { useLanguage } from '../copy'

interface Props extends Pick<ForOne, 'children' | 'forChild'> {
  choose: (childId: ChildId | null) => void
  step: 'post.child' | 'ask.child'
}

/** Only for whoever looks after a child here. A second tap takes the child off again. */
export function WhichChild({ children, forChild, choose, step }: Props) {
  const [{ words: copy, langs }] = useLanguage()
  if (children.length === 0) return null
  const chosen = children.find(({ id }) => id === forChild)
  return (
    <div role="group" aria-label={copy.children.isFor} lang={langs.children.isFor} className="stack">
      <h2>{copy.children.isFor}</h2>
      <div className="choices">
        {children.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            className="choice"
            aria-pressed={id === forChild}
            onClick={() => {
              choose(id === forChild ? null : id)
            }}
            data-step={step}
          >
            {name}
          </button>
        ))}
      </div>
      {chosen && (
        <p className="small soft" lang={langs.children.reads}>
          {copy.children.reads({ name: chosen.name })}
        </p>
      )}
    </div>
  )
}
