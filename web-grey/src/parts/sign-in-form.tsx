import { useEffect, useState } from 'react'
import { useSignIn } from '../../../web/src/flows'
import { en } from '../copy/en'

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
  const { sending, trouble } = state

  return (
    <form
      className="col grow"
      onSubmit={(event) => {
        event.preventDefault()
        void flow.signIn(email, password)
      }}
    >
      <label className="col tight">
        <span className="small soft">{en.signIn.email}</span>
        <input
          className="field"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={({ target }) => {
            setEmail(target.value)
          }}
          data-step="sign-in.email"
        />
      </label>
      <label className="col tight">
        <span className="small soft">{en.signIn.password}</span>
        <input
          className="field"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={({ target }) => {
            setPassword(target.value)
          }}
          data-step="sign-in.password"
        />
      </label>
      <p role="alert">{trouble && en.signIn.trouble[trouble]}</p>
      <button className="big end" type="submit" disabled={sending} data-step="sign-in.go">
        {sending ? en.signIn.going : en.signIn.go}
      </button>
    </form>
  )
}
