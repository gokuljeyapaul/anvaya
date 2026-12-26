import { useState } from 'react'
import { isReady, useAsk } from '../../../web/src/flows'
import type { AskState } from '../../../web/src/flows'
import { en } from '../copy/en'
import { Icon } from '../parts/icons'
import { NotNow, Page } from '../parts/page'
import { SignInForm } from '../parts/sign-in-form'
import { Talk } from '../parts/talk'
import { Link } from '../router'
import { SentScreen } from './sent'

type Flow = ReturnType<typeof useAsk>[1]
type Asking = Extract<AskState, { show: 'question' }>

export function AskScreen({ start }: { start: NonNullable<Parameters<typeof useAsk>[0]> }) {
  const [state, flow] = useAsk(start)
  if (state.show === 'question') return <Question state={state} flow={flow} />
  if (state.show === 'sent') return <SentScreen state={state} flow={flow} />
  if (state.show === 'nobody') {
    return (
      <Page title={en.ask.nobody.title} back="/">
        <p className="soft">{en.ask.nobody.text}</p>
        <Link to="/" className="big end">
          {en.sent.done}
        </Link>
      </Page>
    )
  }
  return <NotNow show={state.show} again={() => void flow.open()} />
}

function Question({ state, flow }: { state: Asking; flow: Flow }) {
  const [isWriting, setIsWriting] = useState(state.words !== '')
  const { who, trouble, sending, recorder } = state
  return (
    <Page title={en.ask.title} back="/">
      <Who state={state} flow={flow} />
      <div role="group" aria-label={en.ask.how} className="ways">
        <button
          aria-pressed={!isWriting}
          onClick={() => {
            setIsWriting(false)
          }}
        >
          <Icon name="microphone" />
          {en.ask.say}
        </button>
        <button
          aria-pressed={isWriting}
          onClick={() => {
            void flow.stop()
            setIsWriting(true)
          }}
        >
          <Icon name="pen" />
          {en.ask.write}
        </button>
      </div>
      {isWriting ? <Write state={state} flow={flow} /> : <Talk {...state} part="ask" flow={flow} />}
      <div className="col end">
        <Trouble trouble={trouble} flow={flow} />
        {trouble !== 'check_needed' && (
          <button
            className="big"
            disabled={sending || recorder.is === 'recording' || !isReady(state)}
            onClick={() => void flow.send()}
            data-step="ask.send"
          >
            {sending ? en.ask.sending : en.ask.send(who?.name ?? null)}
          </button>
        )}
      </div>
    </Page>
  )
}

/** More than these push the big button off the screen. So once one is chosen, the others make room. */
const FEW = 4

function Who({ state: { people, who }, flow }: { state: Asking; flow: Flow }) {
  const isShort = who !== null && people.length > FEW
  const areInOneCircle = new Set(people.map(({ circleId }) => circleId)).size === 1
  return (
    <div role="group" aria-label={en.ask.who} className="col">
      <span className="soft">{en.ask.who}</span>
      <div className="chips">
        {(isShort ? [who] : people).map((one) => (
          <button
            key={one.circleId + one.personId}
            className="chip"
            aria-pressed={one === who}
            onClick={() => {
              flow.choose(one)
            }}
            data-step="ask.who"
          >
            {one.name}
            {!areInOneCircle && <span className="small"> · {one.circleName}</span>}
          </button>
        ))}
        {isShort && (
          <button
            className="chip"
            onClick={() => {
              flow.choose(null)
            }}
          >
            {en.ask.somebodyElse}
          </button>
        )}
      </div>
    </div>
  )
}

function Write({ state: { words, recorder }, flow }: { state: Asking; flow: Flow }) {
  return (
    <label className="col tight">
      <span className="small soft">{en.ask.words}</span>
      <textarea
        className="field"
        maxLength={1000}
        placeholder={en.ask.placeholder}
        value={words}
        onChange={({ target }) => {
          flow.write(target.value)
        }}
        data-step="ask.question"
      />
      <span className="small soft">{recorder.is === 'recorded' ? en.ask.spokenFirst : en.ask.sayHint}</span>
    </label>
  )
}

function Trouble({ trouble, flow }: { trouble: Asking['trouble']; flow: Flow }) {
  return (
    <>
      <p role="alert">{trouble && en.ask.trouble[trouble]}</p>
      {trouble === 'signed_out' && <SignInForm done={() => void flow.send()} />}
      {trouble === 'check_needed' && (
        <>
          <p className="small soft">{en.ask.checkFirst}</p>
          <button className="big" onClick={() => void flow.agree()}>
            {en.ask.agree}
          </button>
        </>
      )}
    </>
  )
}
