import { useState } from 'react'
import { useNewPassword, useSecret } from '../../../web/src/flows'
import { useWords } from '../copy'
import { Field } from '../parts/fields'
import { Page } from '../parts/page'
import { Link } from '../router'

/** Behind the link from the email. */
export function NewPasswordScreen() {
  const secret = useSecret()
  return <Choose key={secret} secret={secret} />
}

function Choose({ secret }: { secret: string | null }) {
  const { forgotten, account } = useWords()
  const [state, flow] = useNewPassword(secret)
  const [password, setPassword] = useState('')
  if (state.show === 'chosen') return <Then says={forgotten.chosen} step="new-password.done" />
  if (state.show === 'link_unusable') return <Then says={forgotten.unusable} step="new-password.unusable" />
  const { sending, trouble } = state
  return (
    <Page title={forgotten.title}>
      <form
        className="col grow"
        onSubmit={(event) => {
          event.preventDefault()
          void flow.choose(password)
        }}
      >
        <Field
          label={account.password}
          hint={account.passwordHint}
          type="password"
          autoComplete="new-password"
          required
          value={password}
          change={setPassword}
          step="new-password.words"
        />
        <p className="soft">{forgotten.ends}</p>
        <p role="alert">{trouble && forgotten.trouble[trouble]}</p>
        <button className="big end" type="submit" disabled={sending} data-step="new-password.save">
          {sending ? forgotten.choosing : forgotten.choose}
        </button>
      </form>
    </Page>
  )
}

function Then({ says: { title, text, go }, step }: { says: Record<'title' | 'text' | 'go', string>; step: string }) {
  return (
    <Page title={title}>
      <p className="soft">{text}</p>
      <Link to="/" className="big end" data-step={step}>
        {go}
      </Link>
    </Page>
  )
}
