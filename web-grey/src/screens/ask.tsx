import type { CircleId } from '@anvaya/shared'
import { useState } from 'react'
import { isReady, useAsk } from '../../../web/src/flows'
import type { AskState } from '../../../web/src/flows'
import { en } from '../copy/en'
import { languageFor } from '../languages'
import { Choice } from '../parts/fields'
import { Icon } from '../parts/icons'
import { NewcomerForm } from '../parts/newcomer'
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
  // With nobody there yet, somebody new is all there is to choose.
  const [isAdding, setIsAdding] = useState(state.people.length === 0)
  if (isAdding) {
    const close = () => {
      setIsAdding(false)
    }
    return <Add state={state} flow={flow} close={close} />
  }
  const add = () => {
    setIsAdding(true)
  }
  return <Ask state={state} flow={flow} add={add} />
}

function Add({ state: { addTo, adding, people }, flow, close }: { state: Asking; flow: Flow; close: () => void }) {
  const [circleId, setCircleId] = useState<CircleId | undefined>(addTo[0]?.circleId)
  if (circleId === undefined) return null
  return (
    <Page title={en.add.title} {...(people.length === 0 && { back: '/' })}>
      <p className="soft">{en.add.text}</p>
      <NewcomerForm
        language={languageFor(navigator.languages)}
        trouble={adding.is === 'refused' ? adding.trouble : null}
        sending={adding.is === 'sending'}
        words={en.add}
        steps={{ name: 'ask.add-name', go: 'ask.add-go' }}
        send={(who) =>
          void flow.add(circleId, who).then(() => {
            const now = flow.now()
            if (now.show === 'question' && now.adding.is === 'no') close()
          })
        }
      >
        {addTo.length > 1 && (
          <Choice
            label={en.newcomer.circle}
            value={circleId}
            options={addTo.map(({ circleId: value, circleName: name }) => ({ value, name }))}
            change={setCircleId}
          />
        )}
      </NewcomerForm>
      {people.length > 0 && (
        <button className="plain" onClick={close}>
          {en.add.cancel}
        </button>
      )}
    </Page>
  )
}

function Ask(props: { state: Asking; flow: Flow; add: () => void }) {
  return props.state.instead ? <AskInstead {...props} /> : <AskAnew {...props} />
}

/** The same question for somebody else, so there is only whom to choose. */
function AskInstead({ state, flow, add }: { state: Asking; flow: Flow; add: () => void }) {
  const { instead } = state
  return (
    <Page title={en.instead.title} back="/">
      <p className="card quote">{instead?.text ?? en.listen.spoken}</p>
      <p className="soft">{en.instead.text}</p>
      <Who state={state} flow={flow} add={add} />
      <Send state={state} flow={flow} />
    </Page>
  )
}

function AskAnew({ state, flow, add }: { state: Asking; flow: Flow; add: () => void }) {
  const [isWriting, setIsWriting] = useState(state.words !== '')
  return (
    <Page title={en.ask.title} back="/">
      <Who state={state} flow={flow} add={add} />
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
          data-step="ask.write"
        >
          <Icon name="pen" />
          {en.ask.write}
        </button>
      </div>
      {isWriting ? <Write state={state} flow={flow} /> : <Talk {...state} part="ask" flow={flow} />}
      <Send state={state} flow={flow} />
    </Page>
  )
}

function Send({ state, flow }: { state: Asking; flow: Flow }) {
  const { who, trouble, sending, recorder } = state
  return (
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
  )
}

/** More than these push the big button off the screen. So once one is chosen, the others make room. */
const FEW = 4

function Who({ state, flow, add }: { state: Asking; flow: Flow; add: () => void }) {
  const { people, who, addTo } = state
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
        {!isShort && addTo.length > 0 && (
          <button className="chip quiet" onClick={add} data-step="ask.add">
            + {en.add.open}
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
