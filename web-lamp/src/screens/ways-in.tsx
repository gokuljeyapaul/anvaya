import type { Passkey } from '@anvaya/shared'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { useWaysIn } from '../../../web/src/flows'
import type { WaysInState } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import type { Said } from '../copy'
import { arrived } from '../../../web-grey/src/dates'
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
  const [{ words: copy, tag }] = useLanguage()
  const [wish, setWish] = useState<Wish | null>(null)
  // Done, so its fields go.
  const now = state.did === null ? wish : null
  const wants = (one: Wish) => () => {
    flow.startAgain()
    setWish(one)
  }
  const words = copy.waysIn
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
    <Page quiet title={words.title} back="/me">
      <p role="alert">{state.trouble && words.trouble[state.trouble]}</p>
      <p role="status" data-step="ways-in.done">
        {state.did && <b>{words.did[state.did]}</b>}
      </p>
      <Passkeys state={state} wants={wants} />
      <Part title={words.password} text={state.hasPassword ? words.hasPassword : words.noPassword}>
        <button className="press other" onClick={wants({ is: 'password' })} data-step="ways-in.new-password">
          {state.hasPassword ? words.changePassword : words.addPassword}
        </button>
      </Part>
      <Part title={words.code} text={codeText(state, copy, tag)}>
        <button className="press other" onClick={wants({ is: 'code' })}>
          {words.newCode}
        </button>
      </Part>
      <button className="word" disabled={state.doing} onClick={() => void flow.signOutOthers()}>
        {words.others}
      </button>
    </Page>
  )
}

/** The day, so that nobody else's code goes unnoticed. */
const codeText = ({ hasRecoveryCode, recoveryCodeMadeAt }: Ways, copy: Said, tag: string) => {
  if (!hasRecoveryCode) return copy.waysIn.noCode
  if (!recoveryCodeMadeAt) return copy.waysIn.hasCode
  return copy.waysIn.hasCodeSince({ day: arrived(recoveryCodeMadeAt, copy.dates, tag) })
}

const Part = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <section className="stack">
    <h2>{title}</h2>
    <p className="soft">{text}</p>
    {children}
  </section>
)

function Passkeys({ state: { passkeys, canPasskey }, wants }: { state: Ways; wants: (wish: Wish) => () => void }) {
  const [{ words: copy, tag }] = useLanguage()
  const words = copy.waysIn
  return (
    <Part title={words.passkeys} text={passkeys.length === 0 ? words.noPasskeys : words.passkeyHint}>
      <ul className="lines">
        {passkeys.map((passkey) => (
          <li key={passkey.id} className="row roomy-row" data-step="ways-in.passkey">
            <span className="grow">
              <b>{passkey.name}</b>
              <br />
              <span className="small soft">{words.added({ day: arrived(passkey.addedAt, copy.dates, tag) })}</span>
            </span>
            <button className="choice" onClick={wants({ is: 'remove', passkey })}>
              {words.remove}
            </button>
          </li>
        ))}
      </ul>
      {canPasskey && (
        <button className="press other" onClick={wants({ is: 'add_passkey' })} data-step="ways-in.add-passkey">
          {words.addPasskey}
        </button>
      )}
    </Part>
  )
}

function Changing({ wish, state, flow, stop }: Props & { wish: Wish; stop: () => void }) {
  const copy = useWords()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [proof, setProof] = useState('')
  const words = copy.waysIn
  const { title, text } = wordsFor(wish, state, words)
  const isFirst = wish.is === 'password' && !state.hasPassword
  const does = {
    add_passkey: () => flow.addPasskey(proof),
    password: () => flow.savePassword({ email, password }, proof),
    code: () => flow.newCode(proof),
    remove: () => (wish.is === 'remove' ? flow.removePasskey(wish.passkey.id, proof) : Promise.resolve()),
  }
  return (
    <Page quiet title={title} scene={<p>{text}</p>}>
      <form
        className="stack roomy"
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
        <p role="alert">{troubleIn(state, isFirst, words)}</p>
        <div className="stack act">
          <button className="press" type="submit" disabled={state.doing} data-step="ways-in.save">
            {state.doing ? words.going : words.go[isFirst ? 'firstPassword' : wish.is]}
          </button>
          <button className="word" type="button" onClick={stop}>
            {words.not}
          </button>
        </div>
      </form>
    </Page>
  )
}

/** For a first password it can also be the email that is taken. Nobody says which. */
const troubleIn = ({ trouble, provesBy }: Ways, isFirst: boolean, words: Said['waysIn']) => {
  const wrong = provesBy === 'passkey' ? 'wrongPasskey' : 'wrong'
  return trouble && words.trouble[trouble === 'wrong' ? (isFirst ? 'wrongFirst' : wrong) : trouble]
}

function wordsFor(wish: Wish, { hasPassword }: Ways, words: Said['waysIn']): { title: string; text: string } {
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
function NewPassword({ isFirst, email, setEmail, password, setPassword }: NewPasswordProps) {
  const copy = useWords()
  return (
    <>
      {isFirst && (
        <Field
          label={copy.waysIn.email}
          type="email"
          autoComplete="username"
          required
          value={email}
          change={setEmail}
          step="ways-in.email"
        />
      )}
      <Field
        label={copy.waysIn.newPassword}
        hint={copy.waysIn.passwordHint}
        type="password"
        autoComplete="new-password"
        required
        value={password}
        change={setPassword}
        step="ways-in.password"
      />
    </>
  )
}
