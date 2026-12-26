import type { CircleId } from '@anvaya/shared'
import type { When as Chosen } from '../../../web/src/flows'
import { en } from '../copy/en'
import type { Writing } from '../screens/post'
import { Field } from './fields'

export function ForWhom({ state, choose }: { state: Writing; choose: (circleId: CircleId) => void }) {
  const { circles, chosen, sentTo, when, reading } = state
  return (
    <div role="group" aria-label={en.post.circles} className="col">
      <h2>{en.post.circles}</h2>
      <div className="chips">
        {circles.map(({ id, name }) => (
          <button
            key={id}
            className="chip"
            aria-pressed={chosen.includes(id)}
            disabled={sentTo.includes(id)}
            onClick={() => {
              choose(id)
            }}
            data-step="post.circle"
          >
            {name}
          </button>
        ))}
      </div>
      {when.is !== 'now' && reading.is === 'ready' && <p className="small soft">{en.post.onlyOne}</p>}
    </div>
  )
}

const WAYS = [
  { is: 'now', words: en.post.now, step: 'post.when-now' },
  { is: 'slow_post', words: en.post.slow, step: 'post.when-slow' },
  { is: 'day', words: en.post.day, step: 'post.when-day' },
] as const

export function When({ state: { when, sentTo }, choose }: { state: Writing; choose: (when: Chosen) => void }) {
  return (
    <div role="group" aria-label={en.post.when} className="col">
      <h2>{en.post.when}</h2>
      {WAYS.map(({ is, words, step }) => (
        <button
          key={is}
          className="card outlined option"
          aria-pressed={when.is === is}
          // Some have it as a letter already, so the others get one too.
          disabled={is === 'now' && sentTo.length > 0}
          onClick={() => {
            if (when.is !== is) choose(is === 'day' ? { is, day: '' } : { is })
          }}
          data-step={step}
        >
          <b>{words.name}</b>
          <span className="small soft">{words.note}</span>
        </button>
      ))}
      {when.is === 'day' && (
        <Field
          label={en.post.whichDay}
          type="date"
          value={when.day}
          change={(day) => {
            choose({ is: 'day', day })
          }}
          step="post.day"
        />
      )}
    </div>
  )
}
