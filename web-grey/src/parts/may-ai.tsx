import { en } from '../copy/en'

interface MayAiProps {
  allowed: boolean | null
  choose: (allowed: boolean) => void
  part?: 'answer' | 'side' | 'me'
  title?: string
  note?: string
}

/** Neither is chosen for them. */
export function MayAi({ allowed, choose, part = 'answer', title = en.answer.ai, note = en.answer.aiNote }: MayAiProps) {
  return (
    <div role="group" aria-labelledby="may-ai" className="card">
      <b id="may-ai">{title}</b>
      <p className="small">{note}</p>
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
