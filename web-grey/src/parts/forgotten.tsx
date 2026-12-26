import { useState } from 'react'
import { useForgotten } from '../../../web/src/flows'
import { useWords } from '../copy'
import { Field } from './fields'

/** Below the form for signing in. Nothing at all where no emails are sent. */
export function Forgotten() {
  const copy = useWords()
  const [state, flow] = useForgotten()
  const [email, setEmail] = useState('')
  if (state.show === 'not_offered') return null
  if (state.show === 'sent') {
    return (
      <p role="status" className="card" data-step="forgotten.sent">
        {copy.forgotten.sent}
      </p>
    )
  }
  const { sending, trouble } = state
  return (
    <details>
      <summary data-step="sign-in.forgotten">{copy.forgotten.open}</summary>
      <form
        className="col"
        onSubmit={(event) => {
          event.preventDefault()
          void flow.ask(email)
        }}
      >
        <p className="small soft">{copy.forgotten.text}</p>
        <Field
          label={copy.signIn.email}
          type="email"
          autoComplete="username"
          required
          value={email}
          change={setEmail}
          step="forgotten.email"
        />
        <p role="alert">{trouble && copy.forgotten.trouble[trouble]}</p>
        <button className="big quiet" type="submit" disabled={sending} data-step="forgotten.send">
          {sending ? copy.forgotten.sending : copy.forgotten.send}
        </button>
      </form>
    </details>
  )
}
