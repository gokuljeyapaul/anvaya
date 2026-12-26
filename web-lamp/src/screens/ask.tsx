import { useState } from 'react'
import { isReady, useAsk } from '../../../web/src/flows'
import type { AskState } from '../../../web/src/flows'
import { Link } from '../../../web-grey/src/router'
import { useLanguage, useWords } from '../copy'
import { Add } from '../parts/add-somebody'
import { Icon } from '../parts/icons'
import { NotYet } from '../parts/not-yet'
import { NotNow, Page } from '../parts/page'
import { SeeSent, useLeftWhileSending } from '../parts/sending'
import { SignInForm } from '../parts/sign-in-form'
import { Talk } from '../parts/talk'
import { WhichChild } from '../parts/which-child'
import { Who } from '../parts/whom-to-ask'
import { figureOf } from '../puppets/who'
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
        <p>{copy.ask.nobody.text}</p>
        <Link to="/" className="press">
          {copy.sent.done}
        </Link>
      </Page>
    )
  }
  return <NotNow show={state.show} again={() => void flow.open()} />
}

const figureFor = ({ who }: Asking) => (who ? figureOf({ id: who.personId, callName: who.name }) : undefined)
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
  return state.instead ? (
    <AskInstead state={state} flow={flow} add={add} />
  ) : (
    <AskAnew state={state} flow={flow} add={add} />
  )
}

interface AskProps {
  state: Asking
  flow: Flow
  add: () => void
}

/** The same question for somebody else, so there is only whom to choose. */
function AskInstead({ state, flow, add }: AskProps) {
  const copy = useWords()
  return (
    <Page
      title={copy.instead.title}
      back="/"
      whoIfRoom={figureFor(state)}
      scene={<Who state={state} flow={flow} add={add} />}
    >
      <p className="large">{state.instead?.text ?? copy.listen.spoken}</p>
      <p>{copy.instead.text}</p>
      <Send state={state} flow={flow} />
    </Page>
  )
}

function AskAnew({ state, flow, add }: AskProps) {
  const copy = useWords()
  const [isWriting, setIsWriting] = useState(state.words !== '')
  const ways: { isIt: boolean; icon: 'microphone' | 'pen'; name: string; step?: string }[] = [
    { isIt: !isWriting, icon: 'microphone', name: copy.ask.say },
    { isIt: isWriting, icon: 'pen', name: copy.ask.write, step: 'ask.write' },
  ]
  return (
    <Page
      title={copy.ask.title}
      back="/"
      whoIfRoom={figureFor(state)}
      scene={<Who state={state} flow={flow} add={add} />}
    >
      {isWriting ? <Write state={state} flow={flow} /> : <Talk {...state} part="ask" flow={flow} />}
      <div role="group" aria-label={copy.ask.how} className="choices centred">
        {ways.map(({ isIt, icon, name, step }) => (
          <button
            key={icon}
            className="choice"
            aria-pressed={isIt}
            onClick={() => {
              if (icon === 'pen') void flow.stop()
              setIsWriting(icon === 'pen')
            }}
            data-step={step}
          >
            <Icon name={icon} />
            {name}
          </button>
        ))}
      </div>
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
    <div className="stack act">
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
          className="press"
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

function Write({ state: { words, recorder }, flow }: { state: Asking; flow: Flow }) {
  const copy = useWords()
  return (
    <label className="asked">
      <span>{copy.ask.words}</span>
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
          <p lang={langs.ask.checkFirst}>{copy.ask.checkFirst}</p>
          <button className="press" lang={langs.ask.agree} onClick={() => void flow.agree()}>
            {copy.ask.agree}
          </button>
        </>
      )}
    </>
  )
}
