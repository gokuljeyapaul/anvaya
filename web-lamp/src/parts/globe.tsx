import { useState } from 'react'
import { useLanguage } from '../copy'
import { Icon } from './icons'

/** On every page. It shows the name of the language in its own letters, for whoever is lost in another one. */
export function Globe() {
  const [{ options, language, loading, isByAi, trouble, words }, flow] = useLanguage()
  const [isOpen, setIsOpen] = useState(false)
  if (options.length < 2) return null
  const now = options.find((one) => one.language === language)
  const { choose, alsoStories, byAi, trouble: troubles } = words.language
  return (
    <div className="globe-place">
      <div
        className="globe"
        onBlur={({ currentTarget, relatedTarget }) => {
          if (!currentTarget.contains(relatedTarget)) setIsOpen(false)
        }}
      >
        <button
          aria-expanded={isOpen}
          aria-label={`${choose}: ${now?.name ?? ''}`}
          className="row"
          onClick={() => {
            setIsOpen(!isOpen)
          }}
          data-step="language.open"
        >
          <Icon name="globe" />
          <span lang={now?.tag}>{now?.name}</span>
        </button>
        {isOpen && (
          <div role="group" aria-label={choose} tabIndex={-1} className="globes stack">
            {options.map((one) => (
              <button
                key={one.language}
                className="choice"
                lang={one.tag}
                aria-pressed={one.language === language}
                aria-busy={one.language === loading}
                onClick={() => void flow.choose(one.language)}
                data-step="language.choose"
              >
                {one.name}
              </button>
            ))}
            <p className="small soft">{alsoStories}</p>
            {isByAi && <p className="small soft">{byAi}</p>}
          </div>
        )}
      </div>
      <p role="status" className="small">
        {trouble && troubles[trouble]}
      </p>
    </div>
  )
}
