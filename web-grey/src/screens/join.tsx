import { useEffect, useState } from 'react'
import { useJoin, useSecret } from '../../../web/src/flows'
import type { JoinState } from '../../../web/src/flows'
import { en } from '../copy/en'
import { Field } from '../parts/fields'
import { NotNow, Page } from '../parts/page'
import { PasskeyInstead, RecoveryCode } from '../parts/passkey'
import { SignInForm } from '../parts/sign-in-form'
import { goTo } from '../router'

type Flow = ReturnType<typeof useJoin>[1]
type Invited = Extract<JoinState, { show: 'invitation' }>

export function JoinScreen() {
  const secret = useSecret()
  return secret === null ? <Says {...en.join.unusable} /> : <Join key={secret} secret={secret} />
}

const Says = ({ title, text }: { title: string; text: string }) => (
  <Page title={title}>
    <p>{text}</p>
  </Page>
)

function Join({ secret }: { secret: string }) {
  const [state, flow] = useJoin(secret)
  const hasJoined = state.show === 'joined'
  useEffect(() => {
    if (hasJoined) goTo('/')
  }, [hasJoined])
  switch (state.show) {
    case 'joined':
      return null
    case 'declined':
      return <Says {...en.join.declined} />
    case 'link_unusable':
      return <Says {...en.join.unusable} />
    case 'recovery_code':
      return <RecoveryCode code={state.code} done={flow.writtenDown} />
    case 'invitation':
      return <Invitation state={state} flow={flow} />
    case 'loading':
    case 'offline':
    case 'failed':
      return <NotNow show={state.show} again={() => void flow.open()} />
  }
}

function Invitation({ state, flow }: { state: Invited; flow: Flow }) {
  const [hasAccount, setHasAccount] = useState(false)
  const { invitation, me } = state
  return (
    <Page title={en.join.title(invitation.invitedBy)}>
      <p className="soft">{en.join.text(invitation.circleName, invitation.name)}</p>
      {me && <WithAccount name={me.name} state={state} flow={flow} />}
      {!me && hasAccount && <SignInForm done={() => void flow.open()} />}
      {!me && !hasAccount && <NewAccount state={state} flow={flow} />}
      <div className="col tight">
        {!me && (
          <button
            className="plain"
            onClick={() => {
              setHasAccount(!hasAccount)
            }}
          >
            {hasAccount ? en.join.noAccount : en.join.haveAccount}
          </button>
        )}
        <button className="plain" disabled={state.sending} onClick={() => void flow.decline()}>
          {en.join.decline}
        </button>
      </div>
    </Page>
  )
}

const Trouble = ({ state: { trouble } }: { state: Invited }) => (
  <p role="alert">{trouble && en.join.trouble[trouble]}</p>
)

function WithAccount({ name, state, flow }: { name: string; state: Invited; flow: Flow }) {
  return (
    <>
      <p>{en.join.signedInAs(name)}</p>
      <Trouble state={state} />
      <button className="big end" disabled={state.sending} onClick={() => void flow.accept()} data-step="join.go">
        {state.sending ? en.join.going : en.join.go}
      </button>
    </>
  )
}

function NewAccount({ state, flow }: { state: Invited; flow: Flow }) {
  const { invitation, sending, canPasskey } = state
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  return (
    <>
      <form
        className="col roomy grow"
        onSubmit={(event) => {
          event.preventDefault()
          void flow.withPassword({ email, password })
        }}
      >
        {invitation.needsEmail && (
          <Field
            label={en.account.email}
            type="email"
            autoComplete="username"
            required
            value={email}
            change={setEmail}
            step="join.email"
          />
        )}
        <Field
          label={en.account.password}
          hint={en.account.passwordHint}
          type="password"
          autoComplete="new-password"
          required
          value={password}
          change={setPassword}
          step="join.password"
        />
        <p className="small soft">{en.ask.checkFirst}</p>
        <Trouble state={state} />
        <button className="big end" type="submit" disabled={sending} data-step="join.go">
          {sending ? en.join.going : en.join.go}
        </button>
      </form>
      {canPasskey && <PasskeyInstead busy={sending} use={() => void flow.withPasskey()} step="join.with-passkey" />}
    </>
  )
}
