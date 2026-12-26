import type { Language } from '@anvaya/shared'
import { useEffect, useState } from 'react'
import { useSignUp } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { firstLanguage } from '../../../web-grey/src/languages'
import { Field, LanguageChoice } from '../parts/fields'
import { Page } from '../parts/page'
import { PasskeyInstead, RecoveryCode } from '../parts/passkey'
import { goTo } from '../../../web-grey/src/router'

export function SignUpScreen() {
  const [app] = useLanguage()
  const { words: copy, langs } = app
  const [state, flow] = useSignUp()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [chosen, setLanguage] = useState<Language | null>(null)
  const language = chosen ?? firstLanguage(app, navigator.languages)
  const isIn = state.show === 'signed_in'
  useEffect(() => {
    if (isIn) goTo('/')
  }, [isIn])
  if (state.show === 'signed_in') return null
  if (state.show === 'recovery_code') return <RecoveryCode code={state.code} done={flow.writtenDown} />
  const { sending, trouble, canPasskey } = state

  return (
    <Page title={copy.signUp.title} back="/" who="young" scene={<p className="large">{copy.signUp.text}</p>}>
      <form
        className="stack roomy"
        onSubmit={(event) => {
          event.preventDefault()
          void flow.withPassword({ name, email, password, language })
        }}
      >
        <Field
          label={copy.account.name}
          autoComplete="name"
          required
          value={name}
          change={setName}
          step="sign-up.name"
        />
        <LanguageChoice label={copy.account.language} value={language} change={setLanguage} />
        <Field
          label={copy.account.email}
          type="email"
          autoComplete="username"
          required
          value={email}
          change={setEmail}
          step="sign-up.email"
        />
        <Field
          label={copy.account.password}
          hint={copy.account.passwordHint}
          type="password"
          autoComplete="new-password"
          required
          value={password}
          change={setPassword}
          step="sign-up.password"
        />
        <p lang={langs.ask.checkFirst}>{copy.ask.checkFirst}</p>
        <p role="alert">{trouble && copy.signUp.trouble[trouble]}</p>
        <button className="press" type="submit" disabled={sending} data-step="sign-up.go">
          {sending ? copy.signUp.going : copy.signUp.go}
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
