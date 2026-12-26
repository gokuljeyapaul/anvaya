import { useLanguage } from '../copy'

interface MayAiProps {
  allowed: boolean | null
  choose: (allowed: boolean) => void
  part?: 'answer' | 'side' | 'me'
}

/** Neither is chosen for them. */
export function MayAi({ allowed, choose, part = 'answer' }: MayAiProps) {
  const [{ words: copy, langs }] = useLanguage()
  const { ai, aiNote } = part === 'me' ? copy.me : copy.answer
  const inEnglish = part === 'me' ? langs.me : langs.answer
  return (
    <div role="group" aria-labelledby="may-ai" className="plainly">
      <h2 id="may-ai" lang={inEnglish.ai}>
        {ai}
      </h2>
      <p lang={inEnglish.aiNote}>{aiNote}</p>
      <div className="choices">
        {[true, false].map((answer) => (
          <button
            key={String(answer)}
            aria-pressed={allowed === answer}
            className="choice"
            onClick={() => {
              choose(answer)
            }}
            lang={answer ? langs.answer.yes : langs.answer.no}
            data-step={`${part}.${answer ? 'ai-yes' : 'ai-no'}`}
          >
            {answer ? copy.answer.yes : copy.answer.no}
          </button>
        ))}
      </div>
    </div>
  )
}
