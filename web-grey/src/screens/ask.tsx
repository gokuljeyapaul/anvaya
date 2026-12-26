import type { CircleId } from '@anvaya/shared'
import { useState } from 'react'
import { isReady, useAsk } from '../../../web/src/flows'
import type { AskState } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { Choice } from '../parts/fields'
import { Icon } from '../parts/icons'
import { NewcomerForm } from '../parts/newcomer'
import { NotYet } from '../parts/not-yet'
import { NotNow, Page } from '../parts/page'
import { SeeSent, useLeftWhileSending } from '../parts/sending'
import { SignInForm } from '../parts/sign-in-form'
import { Talk } from '../parts/talk'
import { WhichChild } from '../parts/which-child'
import { Link } from '../router'
import { SentScreen, StoppedScreen } from './sent'

type Flow = ReturnType<typeof useAsk>[1]
type Asking = Extract<AskState, { show: 'question' }>

export function AskScreen({ start }: { start: NonNullable<Parameters<typeof useAsk>[0]> }) {
  const copy = useWords()
  const [state, flow] = useAsk(start)
  const isAsking = state.show === 'question'
  useLeftWhileSending(isAsking && state.sending, whereItGoes(isAsking ? state.who : null))
  if (state.show === 'question') return <Question state={state} flow={flow} />
  if (state.show === 'sent') return <SentScreen state={state} flow={flow} />
  if (state.show === 'stopped') return <StoppedScreen how={state.how} />
  if (state.show === 'nobody') {
    return (
      <Page title={copy.ask.nobody.title} back="/">
        <p className="soft">{copy.ask.nobody.text}</p>
        <Link to="/" className="big end">
          {copy.sent.done}
        </Link>
      </Page>
    )
  }
  return <NotNow show={state.show} again={() => void flow.open()} />
}

const whereItGoes = (who: Asking['who']) => (who ? `/circles/${who.circleId}` : '/')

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
  const copy = useWords()
  const [circleId, setCircleId] = useState<CircleId | undefined>(addTo[0]?.circleId)
  if (circleId === undefined) return null
  return (
    <Page title={copy.add.title} {...(people.length === 0 && { back: '/' })}>
      <p className="soft">{copy.add.text}</p>
      <NewcomerForm
        trouble={adding.is === 'refused' ? adding.trouble : null}
        sending={adding.is === 'sending'}
        words={copy.add}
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
            label={copy.newcomer.circle}
            value={circleId}
            options={addTo.map(({ circleId: value, circleName: name }) => ({ value, name }))}
            change={setCircleId}
          />
        )}
      </NewcomerForm>
      {people.length > 0 && (
        <button className="plain" onClick={close}>
          {copy.add.cancel}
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
  const copy = useWords()
  const { instead } = state
  return (
    <Page title={copy.instead.title} back="/">
      <p className="card quote">{instead?.text ?? copy.listen.spoken}</p>
      <p className="soft">{copy.instead.text}</p>
      <Who state={state} flow={flow} add={add} />
      <Send state={state} flow={flow} />
    </Page>
  )
}

function AskAnew({ state, flow, add }: { state: Asking; flow: Flow; add: () => void }) {
  const copy = useWords()
  const [isWriting, setIsWriting] = useState(state.words !== '')
  return (
    <Page title={copy.ask.title} back="/">
      <Who state={state} flow={flow} add={add} />
      <div role="group" aria-label={copy.ask.how} className="ways">
        <button
          aria-pressed={!isWriting}
          onClick={() => {
            setIsWriting(false)
          }}
        >
          <Icon name="microphone" />
          {copy.ask.say}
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
          {copy.ask.write}
        </button>
      </div>
      {isWriting ? <Write state={state} flow={flow} /> : <Talk {...state} part="ask" flow={flow} />}
      <WhichChild {...state} choose={flow.chooseChild} step="ask.child" />
      <Send state={state} flow={flow} />
    </Page>
  )
}

/** Sending the same again would only give the same answer. While it waits for somebody else's yes, they can try again. */
const isStuck = ({ trouble, notAllowed }: Asking) =>
  trouble === 'check_needed' || trouble === 'already_sent' || notAllowed.some(({ needsMyYes }) => needsMyYes)

function Send({ state, flow }: { state: Asking; flow: Flow }) {
  const copy = useWords()
  const { people, who, trouble, sending, recorder } = state
  return (
    <div className="col end">
      <Trouble trouble={trouble} flow={flow} sentTo={whereItGoes(who)} />
      <NotYet
        {...state}
        circleName={() => who?.circleName}
        callOf={({ personId, name }) => people.find((one) => one.personId === personId)?.name ?? name}
        allow={flow.allowChild}
        step="ask.allow-child"
      />
      {!isStuck(state) && (
        <button
          className="big"
          disabled={sending || recorder.is === 'recording' || !isReady(state)}
          onClick={() => void flow.send()}
          data-step="ask.send"
        >
          {sending ? copy.ask.sending : who ? copy.ask.sendTo({ name: who.name }) : copy.ask.send}
        </button>
      )}
    </div>
  )
}

/** More than these push the big button off the screen. So once one is chosen, the others make room. */
const FEW = 4

function Who({ state, flow, add }: { state: Asking; flow: Flow; add: () => void }) {
  const copy = useWords()
  const { people, who, addTo } = state
  const isShort = who !== null && people.length > FEW
  const areInOneCircle = new Set(people.map(({ circleId }) => circleId)).size === 1
  return (
    <div role="group" aria-label={copy.ask.who} className="col">
      <span className="soft">{copy.ask.who}</span>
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
            {copy.ask.somebodyElse}
          </button>
        )}
        {!isShort && addTo.length > 0 && (
          <button className="chip quiet" onClick={add} data-step="ask.add">
            + {copy.add.open}
          </button>
        )}
      </div>
    </div>
  )
}

function Write({ state: { words, recorder }, flow }: { state: Asking; flow: Flow }) {
  const copy = useWords()
  return (
    <label className="col tight">
      <span className="small soft">{copy.ask.words}</span>
      <textarea
        className="field"
        maxLength={1000}
        placeholder={copy.ask.placeholder}
        value={words}
        onChange={({ target }) => {
          flow.write(target.value)
        }}
        data-step="ask.question"
      />
      <span className="small soft">{recorder.is === 'recorded' ? copy.ask.spokenFirst : copy.ask.sayHint}</span>
    </label>
  )
}

function Trouble({ trouble, flow, sentTo }: { trouble: Asking['trouble']; flow: Flow; sentTo: string }) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <>
      <p role="alert" lang={trouble ? langs.ask.trouble[trouble] : undefined}>
        {trouble && copy.ask.trouble[trouble]}
      </p>
      {trouble === 'already_sent' && <SeeSent to={sentTo} />}
      {trouble === 'signed_out' && <SignInForm done={() => void flow.send()} />}
      {trouble === 'check_needed' && (
        <>
          <p className="small soft" lang={langs.ask.checkFirst}>
            {copy.ask.checkFirst}
          </p>
          <button className="big" lang={langs.ask.agree} onClick={() => void flow.agree()}>
            {copy.ask.agree}
          </button>
        </>
      )}
    </>
  )
}
