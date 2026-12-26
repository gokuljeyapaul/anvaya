import type { Language } from '@anvaya/shared'
import { useState } from 'react'
import type { ReactNode } from 'react'
import type { Newcomer, NewcomerTrouble } from '../../../web/src/flows'
import { en } from '../copy/en'
import { Field, LanguageChoice } from './fields'
import { SignInForm } from './sign-in-form'

interface NewcomerFormProps {
  /** What the language starts with. */
  language: Language
  trouble: NewcomerTrouble | null
  sending: boolean
  words: { go: string; going: string }
  steps: { name: string; go: string }
  send: (who: Newcomer) => void
  children?: ReactNode
}

/** Who somebody new to a circle is. */
export function NewcomerForm({ language: first, trouble, sending, words, steps, send, children }: NewcomerFormProps) {
  const [name, setName] = useState('')
  const [callName, setCallName] = useState('')
  const [language, setLanguage] = useState(first)
  const go = () => {
    send({ name, callName, language })
  }
  return (
    <>
      <form
        className="col roomy grow"
        onSubmit={(event) => {
          event.preventDefault()
          go()
        }}
      >
        <Field label={en.newcomer.name} value={name} change={setName} required autoComplete="off" step={steps.name} />
        <Field
          label={en.newcomer.callName}
          hint={en.newcomer.callNameHint}
          value={callName}
          change={setCallName}
          autoComplete="off"
        />
        <LanguageChoice label={en.newcomer.language} value={language} change={setLanguage} />
        {children}
        <p role="alert">{trouble && en.newcomer.trouble[trouble]}</p>
        {trouble !== 'signed_out' && (
          <button className="big end" type="submit" disabled={sending} data-step={steps.go}>
            {sending ? words.going : words.go}
          </button>
        )}
      </form>
      {trouble === 'signed_out' && <SignInForm done={go} />}
    </>
  )
}
