import { en } from '../copy/en'

/** Neither is chosen for them. */
export function MayAi({ allowed, choose }: { allowed: boolean | null; choose: (allowed: boolean) => void }) {
  return (
    <div role="group" aria-labelledby="may-ai" className="card">
      <b id="may-ai">{en.answer.ai}</b>
      <p className="small">{en.answer.aiNote}</p>
      <div className="yes-or-no">
        {[true, false].map((answer) => (
          <button
            key={String(answer)}
            aria-pressed={allowed === answer}
            className="chip"
            onClick={() => {
              choose(answer)
            }}
            data-step={answer ? 'answer.ai-yes' : 'answer.ai-no'}
          >
            {answer ? en.answer.yes : en.answer.no}
          </button>
        ))}
      </div>
    </div>
  )
}
