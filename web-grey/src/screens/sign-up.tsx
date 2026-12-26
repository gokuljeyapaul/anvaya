import { useEffect, useState } from 'react'
import { useSignUp } from '../../../web/src/flows'
import { en } from '../copy/en'
import { languageFor } from '../languages'
import { Field, LanguageChoice } from '../parts/fields'
import { Page } from '../parts/page'
import { PasskeyInstead, RecoveryCode } from '../parts/passkey'
import { goTo } from '../router'

export function SignUpScreen() {
  const [state, flow] = useSignUp()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [language, setLanguage] = useState(() => languageFor(navigator.languages))
  const isIn = state.show === 'signed_in'
  useEffect(() => {
    if (isIn) goTo('/')
  }, [isIn])
  if (state.show === 'signed_in') return null
  if (state.show === 'recovery_code') return <RecoveryCode code={state.code} done={flow.writtenDown} />
  const { sending, trouble, canPasskey } = state

  return (
    <Page title={en.signUp.title} back="/">
      <p className="soft">{en.signUp.text}</p>
      <form
        className="col roomy grow"
        onSubmit={(event) => {
          event.preventDefault()
          void flow.withPassword({ name, email, password, language })
        }}
      >
        <Field label={en.account.name} autoComplete="name" required value={name} change={setName} step="sign-up.name" />
        <LanguageChoice label={en.account.language} value={language} change={setLanguage} />
        <Field
          label={en.account.email}
          type="email"
          autoComplete="username"
          required
          value={email}
          change={setEmail}
          step="sign-up.email"
        />
        <Field
          label={en.account.password}
          hint={en.account.passwordHint}
          type="password"
          autoComplete="new-password"
          required
          value={password}
          change={setPassword}
          step="sign-up.password"
        />
        <p className="small soft">{en.ask.checkFirst}</p>
        <p role="alert">{trouble && en.signUp.trouble[trouble]}</p>
        <button className="big end" type="submit" disabled={sending} data-step="sign-up.go">
          {sending ? en.signUp.going : en.signUp.go}
        </button>
      </form>
      {canPasskey && (
        <PasskeyInstead
          busy={sending}
          use={() => void flow.withPasskey({ name, language })}
          step="sign-up.with-passkey"
        />
      )}
    </Page>
  )
}
