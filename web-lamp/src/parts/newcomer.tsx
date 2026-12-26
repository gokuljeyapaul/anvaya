import type { Language } from '@anvaya/shared'
import { useState } from 'react'
import type { ReactNode } from 'react'
import type { Newcomer, NewcomerTrouble } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { firstLanguage } from '../../../web-grey/src/languages'
import { Field, LanguageChoice } from './fields'
import { SignInForm } from './sign-in-form'

interface NewcomerFormProps {
  trouble: NewcomerTrouble | null
  sending: boolean
  words: { go: string; going: string }
  steps: { name: string; go: string }
  send: (who: Newcomer) => void
  children?: ReactNode
}

/** Who somebody new to a circle is. */
export function NewcomerForm({ trouble, sending, words, steps, send, children }: NewcomerFormProps) {
  const [app] = useLanguage()
  const copy = app.words
  const [name, setName] = useState('')
  const [callName, setCallName] = useState('')
  const [chosen, setLanguage] = useState<Language | null>(null)
  const language = chosen ?? firstLanguage(app, navigator.languages)
  const go = () => {
    send({ name, callName, language })
  }
  return (
    <>
      <form
        className="stack roomy"
        onSubmit={(event) => {
          event.preventDefault()
          go()
        }}
      >
        <Field label={copy.newcomer.name} value={name} change={setName} required autoComplete="off" step={steps.name} />
        <Field
          label={copy.newcomer.callName}
          hint={copy.newcomer.callNameHint}
          value={callName}
          change={setCallName}
          autoComplete="off"
        />
        <LanguageChoice label={copy.newcomer.language} value={language} change={setLanguage} />
        {children}
        <p role="alert">{trouble && copy.newcomer.trouble[trouble]}</p>
        {trouble !== 'signed_out' && (
          <button className="press" type="submit" disabled={sending} data-step={steps.go}>
            {sending ? words.going : words.go}
          </button>
        )}
      </form>
      {trouble === 'signed_out' && <SignInForm done={go} />}
    </>
  )
}
