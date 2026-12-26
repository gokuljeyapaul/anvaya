import { useEffect, useState } from 'react'
import { useJoin, useSecret, useSuggestedIn } from '../../../web/src/flows'
import type { JoinState } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { Field } from '../parts/fields'
import { NotNow, Page } from '../parts/page'
import { PasskeyInstead, RecoveryCode } from '../parts/passkey'
import { SignInForm } from '../parts/sign-in-form'
import { goTo } from '../router'

type Flow = ReturnType<typeof useJoin>[1]
type Invited = Extract<JoinState, { show: 'invitation' }>

export function JoinScreen() {
  const copy = useWords()
  const secret = useSecret()
  return secret === null ? <Says {...copy.join.unusable} /> : <Join key={secret} secret={secret} />
}

const Says = ({ title, text }: { title: string; text: string }) => (
  <Page title={title}>
    <p>{text}</p>
  </Page>
)

function Join({ secret }: { secret: string }) {
  const copy = useWords()
  const [state, flow] = useJoin(secret)
  switch (state.show) {
    case 'joined':
      return <Joined />
    case 'declined':
      return <Says {...copy.join.declined} />
    case 'link_unusable':
      return <Says {...copy.join.unusable} />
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

/** Home, unless whoever invited them has suggested who they are. */
function Joined() {
  const [state] = useSuggestedIn()
  useEffect(() => {
    if (state.show === 'known') goTo(state.circleId === null ? '/' : `/circles/${state.circleId}/who`)
  }, [state])
  return null
}

function Invitation({ state, flow }: { state: Invited; flow: Flow }) {
  const copy = useWords()
  const [hasAccount, setHasAccount] = useState(false)
  const { invitation, me } = state
  return (
    <Page title={copy.join.title({ from: invitation.invitedBy })}>
      <p className="soft">{copy.join.text({ circle: invitation.circleName, name: invitation.name })}</p>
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
            {hasAccount ? copy.join.noAccount : copy.join.haveAccount}
          </button>
        )}
        <button className="plain" disabled={state.sending} onClick={() => void flow.decline()}>
          {copy.join.decline}
        </button>
      </div>
    </Page>
  )
}

function Trouble({ state: { trouble } }: { state: Invited }) {
  const copy = useWords()
  return <p role="alert">{trouble && copy.join.trouble[trouble]}</p>
}

function WithAccount({ name, state, flow }: { name: string; state: Invited; flow: Flow }) {
  const copy = useWords()
  return (
    <>
      <p>{copy.join.signedInAs({ name })}</p>
      <Trouble state={state} />
      <button className="big end" disabled={state.sending} onClick={() => void flow.accept()} data-step="join.go">
        {state.sending ? copy.join.going : copy.join.go}
      </button>
    </>
  )
}

function NewAccount({ state, flow }: { state: Invited; flow: Flow }) {
  const [{ words: copy, langs }] = useLanguage()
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
            label={copy.account.email}
            type="email"
            autoComplete="username"
            required
            value={email}
            change={setEmail}
            step="join.email"
          />
        )}
        <Field
          label={copy.account.password}
          hint={copy.account.passwordHint}
          type="password"
          autoComplete="new-password"
          required
          value={password}
          change={setPassword}
          step="join.password"
        />
        <p className="small soft" lang={langs.ask.checkFirst}>
          {copy.ask.checkFirst}
        </p>
        <Trouble state={state} />
        <button className="big end" type="submit" disabled={sending} data-step="join.go">
          {sending ? copy.join.going : copy.join.go}
        </button>
      </form>
      {canPasskey && <PasskeyInstead busy={sending} use={() => void flow.withPasskey()} step="join.with-passkey" />}
    </>
  )
}
