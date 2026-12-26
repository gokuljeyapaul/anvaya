import type { ReactNode } from 'react'
import { useState } from 'react'
import { isReady, useAsk } from '../../../web/src/flows'
import type { AskState } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { Icon } from '../parts/icons'
import { NotBuilt } from '../parts/not-built'
import { NotNow, Page } from '../parts/page'
import { SignInForm } from '../parts/sign-in-form'
import { Talk } from '../parts/talk'
import { WhichChild } from '../parts/which-child'
import { Puppet } from '../puppets/puppet'
import { figureOf } from '../puppets/who'

type Flow = ReturnType<typeof useAsk>[1]
type Asking = Extract<AskState, { show: 'question' }>

export function AskScreen({ start }: { start: NonNullable<Parameters<typeof useAsk>[0]> }) {
  const [state, flow] = useAsk(start)
  if (state.show === 'question') return <Ask state={state} flow={flow} />
  if (state.show === 'sent' || state.show === 'stopped' || state.show === 'nobody') return <NotBuilt />
  return <NotNow show={state.show} again={() => void flow.open()} />
}

function Ask({ state, flow }: { state: Asking; flow: Flow }) {
  const copy = useWords()
  const [isWriting, setIsWriting] = useState(state.words !== '')
  const ways: { isIt: boolean; icon: 'microphone' | 'pen'; name: string; step?: string }[] = [
    { isIt: !isWriting, icon: 'microphone', name: copy.ask.say },
    { isIt: isWriting, icon: 'pen', name: copy.ask.write, step: 'ask.write' },
  ]
  return (
    <Page title={copy.ask.title} back="/" scene={<Who state={state} flow={flow} />}>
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

function Send({ state, flow }: { state: Asking; flow: Flow }) {
  const copy = useWords()
  const { who, trouble, sending, recorder } = state
  return (
    <div className="stack wide">
      <Trouble trouble={trouble} flow={flow} />
      {trouble !== 'check_needed' && (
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

/** With more than these, whoever is chosen stands alone. */
const FEW = 6

/** Everybody one can ask stands in a line. The light goes to whom they choose. */
function Who({ state: { people, who, addTo }, flow }: { state: Asking; flow: Flow }) {
  const copy = useWords()
  const isShort = who !== null && people.length > FEW
  const areInOneCircle = new Set(people.map(({ circleId }) => circleId)).size === 1
  return (
    <div role="group" aria-label={copy.ask.who} className="stack">
      <p>{copy.ask.who}</p>
      <div className="who">
        {(isShort ? [who] : people).map((one) => (
          <Somebody
            key={one.circleId + one.personId}
            isChosen={one === who}
            name={one.name}
            under={areInOneCircle ? null : one.circleName}
            choose={() => {
              flow.choose(one)
            }}
          >
            <Puppet figure={figureOf({ id: one.personId, callName: one.name })} />
          </Somebody>
        ))}
        {isShort && (
          <button
            onClick={() => {
              flow.choose(null)
            }}
          >
            <span className="name">{copy.ask.somebodyElse}</span>
          </button>
        )}
        {!isShort && addTo.length > 0 && (
          <button data-step="ask.add">
            <span className="spot new-one">
              <Icon name="plus" />
            </span>
            <span className="name">{copy.add.open}</span>
          </button>
        )}
      </div>
    </div>
  )
}

interface SomebodyProps {
  isChosen: boolean
  name: string
  under: string | null
  choose: () => void
  children: ReactNode
}
function Somebody({ isChosen, name, under, choose, children }: SomebodyProps) {
  return (
    <button aria-pressed={isChosen} onClick={choose} data-step="ask.who">
      <span className="spot">{children}</span>
      <span className="name">{name}</span>
      {under && <span className="small soft">{under}</span>}
    </button>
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

function Trouble({ trouble, flow }: { trouble: Asking['trouble']; flow: Flow }) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <>
      <p role="alert">{trouble && copy.ask.trouble[trouble]}</p>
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
