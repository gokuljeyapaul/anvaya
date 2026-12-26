import { en } from '../copy/en'

interface MayAiProps {
  allowed: boolean | null
  choose: (allowed: boolean) => void
  part?: 'answer' | 'side'
}

/** Neither is chosen for them. */
export function MayAi({ allowed, choose, part = 'answer' }: MayAiProps) {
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
            data-step={`${part}.${answer ? 'ai-yes' : 'ai-no'}`}
          >
            {answer ? en.answer.yes : en.answer.no}
          </button>
        ))}
      </div>
    </div>
  )
}
