import { useEffect, useState } from 'react'
import { useSignIn } from '../../../web/src/flows'
import { en } from '../copy/en'
import { Field } from './fields'

export function SignInForm({ done }: { done: () => void }) {
  const [state, flow] = useSignIn()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const isIn = state.show === 'signed_in'
  useEffect(() => {
    if (isIn) done()
    // Once, when they are in. What `done` is made of may change with every look at the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isIn])
  if (state.show === 'signed_in') return null
  const { sending, trouble, canPasskey } = state

  return (
    <form
      className="col grow"
      onSubmit={(event) => {
        event.preventDefault()
        void flow.signIn(email, password)
      }}
    >
      <Field
        label={en.signIn.email}
        type="email"
        autoComplete="username"
        required
        value={email}
        change={setEmail}
        step="sign-in.email"
      />
      <Field
        label={en.signIn.password}
        type="password"
        autoComplete="current-password"
        required
        value={password}
        change={setPassword}
        step="sign-in.password"
      />
      <p role="alert">{trouble && en.signIn.trouble[trouble]}</p>
      <div className="col end">
        <button className="big" type="submit" disabled={sending} data-step="sign-in.go">
          {sending ? en.signIn.going : en.signIn.go}
        </button>
        {canPasskey && (
          <button
            type="button"
            className="big quiet"
            disabled={sending}
            onClick={() => void flow.withPasskey()}
            data-step="sign-in.with-passkey"
          >
            {en.signIn.passkey}
          </button>
        )}
      </div>
    </form>
  )
}
