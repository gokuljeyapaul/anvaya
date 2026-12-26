import type { CircleId } from '@anvaya/shared'
import type { When as Chosen } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import type { Writing } from '../screens/post'
import { Field } from './fields'

export function ForWhom({ state, choose }: { state: Writing; choose: (circleId: CircleId) => void }) {
  const copy = useWords()
  const { circles, chosen, sentTo, when, reading } = state
  return (
    <div role="group" aria-label={copy.post.circles} className="col">
      <h2>{copy.post.circles}</h2>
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
      {when.is !== 'now' && reading.is === 'ready' && <p className="small soft">{copy.post.onlyOne}</p>}
    </div>
  )
}

export function When({
  state: { when, sentTo, forChild },
  choose,
}: {
  state: Writing
  choose: (when: Chosen) => void
}) {
  const [{ words: copy, langs }] = useLanguage()
  const now =
    forChild === null
      ? { words: copy.post.now, lang: langs.post.now.note }
      : { words: { ...copy.post.now, note: copy.post.nowForChild }, lang: langs.post.nowForChild }
  const ways = [
    { is: 'now', ...now, step: 'post.when-now' },
    { is: 'slow_post', words: copy.post.slow, lang: langs.post.slow.note, step: 'post.when-slow' },
    { is: 'day', words: copy.post.day, lang: langs.post.day.note, step: 'post.when-day' },
  ] as const
  return (
    <div role="group" aria-label={copy.post.when} className="col">
      <h2>{copy.post.when}</h2>
      {ways.map(({ is, words, lang, step }) => (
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
          <span className="small soft" lang={lang}>
            {words.note}
          </span>
        </button>
      ))}
      {when.is === 'day' && (
        <Field
          label={copy.post.whichDay}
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
