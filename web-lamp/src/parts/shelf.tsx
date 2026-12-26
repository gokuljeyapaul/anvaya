import type { Child, OnShelf, TurnId } from '@anvaya/shared'
import { useChildren } from '../../../web/src/flows'
import type { useShelf } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { Link } from '../../../web-grey/src/router'

const lookAt = (childId: Child['id'], turnId: TurnId) => `/children/${childId}/stories/${turnId}`

/** On a story, for whoever looks after a child here. */
export function OntoAShelf({ storyId }: { storyId: TurnId }) {
  const [{ words: copy, langs }] = useLanguage()
  const [state] = useChildren()
  if (state.show !== 'ready') return null
  const { children } = state.data
  const [first] = children
  if (!first) return null
  if (children.length === 1) {
    return (
      <Link to={lookAt(first.id, storyId)} className="press other" data-step="shelf.choose">
        {copy.shelf.choose({ name: first.name })}
      </Link>
    )
  }
  return (
    <details className="fold">
      <summary lang={langs.shelf.chooseOne} data-step="shelf.choose">
        {copy.shelf.chooseOne}
      </summary>
      <div className="choices">
        {children.map(({ id, name }) => (
          <Link key={id} to={lookAt(id, storyId)} className="choice" data-step="shelf.child">
            {name}
          </Link>
        ))}
      </div>
    </details>
  )
}

/** What this child finds, as their adult sees it. */
export function ShelfOf({ child, shelf: [state, flow] }: { child: Child; shelf: ReturnType<typeof useShelf> }) {
  const copy = useWords()
  if (state.show !== 'ready') return null
  const { stories, isBusy, trouble } = state.data
  return (
    <section className="stack">
      <h2>{copy.shelf.onIt}</h2>
      {stories.length === 0 && <p className="soft">{copy.shelf.none}</p>}
      {stories.map((story) => (
        <div key={story.turnId} className="item">
          <b className="sign">{story.title}</b>
          {!story.isOpen && <Changed child={child} story={story} />}
          <button
            className="word"
            disabled={isBusy}
            onClick={() => void flow.takeOff(story.turnId)}
            data-step="shelf.off"
          >
            {copy.shelf.off}
          </button>
        </div>
      ))}
      <p role="alert">{trouble && copy.shelf.trouble[trouble]}</p>
    </section>
  )
}

function Changed({ child: { id, name }, story: { turnId } }: { child: Child; story: OnShelf }) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <>
      <p className="soft" lang={langs.shelf.changed}>
        {copy.shelf.changed({ name })}
      </p>
      <Link to={lookAt(id, turnId)} className="press other" data-step="shelf.again">
        {copy.shelf.again}
      </Link>
    </>
  )
}
