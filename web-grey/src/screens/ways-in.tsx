import type { Passkey } from '@anvaya/shared'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useWaysIn } from '../../../web/src/flows'
import type { WaysInState } from '../../../web/src/flows'
import { en } from '../copy/en'
import { arrived } from '../dates'
import { Field } from '../parts/fields'
import { NotNow, Page } from '../parts/page'
import { RecoveryCode } from '../parts/passkey'

type Flow = ReturnType<typeof useWaysIn>[1]
type Ways = Extract<WaysInState, { show: 'ways' }>
/** One change at a time, each with its own few fields. */
type Wish = { is: 'add_passkey' | 'password' | 'code' } | { is: 'remove'; passkey: Passkey }
interface Props {
  state: Ways
  flow: Flow
}

export function WaysInScreen() {
  const [state, flow] = useWaysIn()
  if (state.show === 'recovery_code') return <RecoveryCode code={state.code} done={() => void flow.writtenDown()} />
  if (state.show !== 'ways') return <NotNow show={state.show} again={() => void flow.open()} />
  return <All state={state} flow={flow} />
}

function All({ state, flow }: Props) {
  const [wish, setWish] = useState<Wish | null>(null)
  // Done, so its fields go.
  const now = state.did === null ? wish : null
  const wants = (one: Wish) => () => {
    flow.startAgain()
    setWish(one)
  }
  const words = en.waysIn
  if (now) {
    return (
      <Changing
        key={now.is}
        wish={now}
        state={state}
        flow={flow}
        stop={() => {
          flow.startAgain()
          setWish(null)
        }}
      />
    )
  }
  return (
    <Page title={words.title} back="/me">
      <p role="alert">{state.trouble && words.trouble[state.trouble]}</p>
      <p role="status" data-step="ways-in.done">
        {state.did && <b>{words.did[state.did]}</b>}
      </p>
      <Passkeys state={state} wants={wants} />
      <Part title={words.password} text={state.hasPassword ? words.hasPassword : words.noPassword}>
        <button className="big quiet" onClick={wants({ is: 'password' })} data-step="ways-in.new-password">
          {state.hasPassword ? words.changePassword : words.addPassword}
        </button>
      </Part>
      <Part title={words.code} text={codeText(state)}>
        <button className="big quiet" onClick={wants({ is: 'code' })}>
          {words.newCode}
        </button>
      </Part>
      <button className="plain" disabled={state.doing} onClick={() => void flow.signOutOthers()}>
        {words.others}
      </button>
    </Page>
  )
}

/** The day, so that nobody else's code goes unnoticed. */
const codeText = ({ hasRecoveryCode, recoveryCodeMadeAt }: Ways) => {
  if (!hasRecoveryCode) return en.waysIn.noCode
  return recoveryCodeMadeAt ? `${en.waysIn.hasCode}: ${arrived(recoveryCodeMadeAt, en.dates)}` : en.waysIn.hasCode
}

const Part = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <section className="col">
    <h2>{title}</h2>
    <p className="soft">{text}</p>
    {children}
  </section>
)

function Passkeys({ state: { passkeys, canPasskey }, wants }: { state: Ways; wants: (wish: Wish) => () => void }) {
  const words = en.waysIn
  return (
    <Part title={words.passkeys} text={passkeys.length === 0 ? words.noPasskeys : words.passkeyHint}>
      <ul className="lines">
        {passkeys.map((passkey) => (
          <li key={passkey.id} className="row roomy-row" data-step="ways-in.passkey">
            <span className="grow">
              <b>{passkey.name}</b>
              <br />
              <span className="small soft">
                {words.added}: {arrived(passkey.addedAt, en.dates)}
              </span>
            </span>
            <button className="chip" onClick={wants({ is: 'remove', passkey })}>
              {words.remove}
            </button>
          </li>
        ))}
      </ul>
      {canPasskey && (
        <button className="big quiet" onClick={wants({ is: 'add_passkey' })} data-step="ways-in.add-passkey">
          {words.addPasskey}
        </button>
      )}
    </Part>
  )
}

function Changing({ wish, state, flow, stop }: Props & { wish: Wish; stop: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [proof, setProof] = useState('')
  const words = en.waysIn
  const { title, text } = wordsFor(wish, state)
  const isFirst = wish.is === 'password' && !state.hasPassword
  const does = {
    add_passkey: () => flow.addPasskey(proof),
    password: () => flow.savePassword({ email, password }, proof),
    code: () => flow.newCode(proof),
    remove: () => (wish.is === 'remove' ? flow.removePasskey(wish.passkey.id, proof) : Promise.resolve()),
  }
  return (
    <Page title={title}>
      <p className="soft">{text}</p>
      <form
        className="col roomy grow"
        onSubmit={(event) => {
          event.preventDefault()
          void does[wish.is]()
        }}
      >
        {wish.is === 'password' && <NewPassword {...{ email, setEmail, password, setPassword }} isFirst={isFirst} />}
        {state.provesBy === 'password' ? (
          <Field
            label={words.proof}
            type="password"
            autoComplete="current-password"
            required
            value={proof}
            change={setProof}
            step="ways-in.proof"
          />
        ) : (
          <p className="small soft">{words.proofByPhone}</p>
        )}
        <p role="alert">{troubleIn(state, isFirst)}</p>
        <div className="col end">
          <button className="big" type="submit" disabled={state.doing} data-step="ways-in.save">
            {state.doing ? words.going : words.go[isFirst ? 'firstPassword' : wish.is]}
          </button>
          <button className="plain" type="button" onClick={stop}>
            {words.not}
          </button>
        </div>
      </form>
    </Page>
  )
}

/** For a first password it can also be the email that is taken. Nobody says which. */
const troubleIn = ({ trouble, provesBy }: Ways, isFirst: boolean) => {
  const wrong = provesBy === 'passkey' ? 'wrongPasskey' : 'wrong'
  return trouble && en.waysIn.trouble[trouble === 'wrong' ? (isFirst ? 'wrongFirst' : wrong) : trouble]
}

function wordsFor(wish: Wish, { hasPassword }: Ways): { title: string; text: string } {
  const words = en.waysIn
  switch (wish.is) {
    case 'add_passkey':
      return { title: words.addPasskey, text: words.passkeyHint }
    case 'remove':
      return { title: words.removing, text: words.removeText }
    case 'code':
      return { title: words.newCode, text: words.newCodeText }
    case 'password':
      return hasPassword
        ? { title: words.changePassword, text: words.changeText }
        : { title: words.addPassword, text: words.noPassword }
  }
}

interface NewPasswordProps {
  isFirst: boolean
  email: string
  setEmail: (email: string) => void
  password: string
  setPassword: (password: string) => void
}
const NewPassword = ({ isFirst, email, setEmail, password, setPassword }: NewPasswordProps) => (
  <>
    {isFirst && (
      <Field
        label={en.waysIn.email}
        type="email"
        autoComplete="username"
        required
        value={email}
        change={setEmail}
        step="ways-in.email"
      />
    )}
    <Field
      label={en.waysIn.newPassword}
      hint={en.waysIn.passwordHint}
      type="password"
      autoComplete="new-password"
      required
      value={password}
      change={setPassword}
      step="ways-in.password"
    />
  </>
)
