import { VOICE_PROMISES } from '@anvaya/shared'
import { useState } from 'react'
import { isReadyToLend, useMyVoice } from '../../../web/src/flows'
import type { MyVoice } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { NotNow, Page } from '../parts/page'
import { SignInForm } from '../parts/sign-in-form'
import { Talk } from '../parts/talk'

type Flow = ReturnType<typeof useMyVoice>[1]
interface Props {
  state: MyVoice
  flow: Flow
}

/** Lending one's voice, with everything that it means, and taking it back. */
export function MyVoiceScreen() {
  const [{ words: copy, langs }] = useLanguage()
  const [state, flow] = useMyVoice()
  if (state.show !== 'voice') return <NotNow show={state.show} again={() => void flow.open()} />
  const { lent, circles, doing, trouble } = state
  return (
    <Page quiet title={copy.lend.title} back="/me">
      <p lang={langs.lend.text}>{copy.lend.text}</p>
      {doing === 'taken_back' && (
        <p role="status" className="plainly" lang={langs.lend.takenBack} data-step="voice.taken-back">
          {copy.lend.takenBack}
        </p>
      )}
      <Lent state={state} flow={flow} />
      {circles.length === 0 && <p className="soft">{copy.lend.noCircle}</p>}
      {circles.length > 0 && lent && (
        // Closed again once a change was kept.
        <details key={doing} className="fold">
          <summary>{copy.lend.changeIt}</summary>
          <Lend state={state} flow={flow} />
        </details>
      )}
      {circles.length > 0 && !lent && <Lend state={state} flow={flow} />}
      <p role="alert">{trouble && copy.lend.trouble[trouble]}</p>
      {trouble === 'signed_out' && <SignInForm done={() => void flow.lend()} />}
    </Page>
  )
}

function Lent({ state: { lent, doing }, flow }: Props) {
  const [{ words: copy, langs, tag }] = useLanguage()
  const [isAsking, setIsAsking] = useState(false)
  if (!lent) return null
  const isBusy = doing === 'lending' || doing === 'taking_back'
  const since = new Intl.DateTimeFormat(tag, { dateStyle: 'long' }).format(new Date(lent.agreedAt))
  const { title, text, yes, no } = copy.lend.sure
  return (
    <section className="plainly">
      <div className="stack tight" data-step="voice.lent">
        <h2 lang={langs.lend.lentIn}>{copy.lend.lentIn({ names: lent.circles.map(({ name }) => name) })}</h2>
        <p className="small soft">{copy.lend.since({ day: since })}</p>
      </div>
      {isAsking ? (
        <div role="group" aria-labelledby="sure-about-voice" className="stack" lang={langs.lend.sure.title}>
          <b id="sure-about-voice">{title}</b>
          <p>{text}</p>
          <button
            className="press"
            disabled={isBusy}
            onClick={() => void flow.takeBack()}
            data-step="voice.yes-take-back"
          >
            {yes}
          </button>
          <button
            className="word"
            onClick={() => {
              setIsAsking(false)
            }}
            data-step="voice.keep"
          >
            {no}
          </button>
        </div>
      ) : (
        <button
          className="press other"
          disabled={isBusy}
          onClick={() => {
            setIsAsking(true)
          }}
          lang={langs.lend.takeBack}
          data-step="voice.take-back"
        >
          {copy.lend.takeBack}
        </button>
      )}
    </section>
  )
}

function Lend({ state, flow }: Props) {
  const copy = useWords()
  return (
    <div className="stack roomy">
      <section className="stack">
        <h2>{state.lent ? copy.lend.recordAgain : copy.lend.record}</h2>
        <p className="large">{copy.lend.lines}</p>
        <Talk {...state} part="voice" limit={copy.lend.limit} flow={flow} />
      </section>
      <Circles state={state} flow={flow} />
      <Agree state={state} flow={flow} />
    </div>
  )
}

function Circles({ state: { circles, chosen }, flow }: Props) {
  const copy = useWords()
  return (
    <div role="group" aria-label={copy.lend.circles} className="stack">
      <h2>{copy.lend.circles}</h2>
      <div className="choices">
        {circles.map(({ id, name }) => (
          <button
            key={id}
            className="choice"
            aria-pressed={chosen.includes(id)}
            onClick={() => {
              flow.choose(id)
            }}
            data-step="voice.circle"
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Every promise stands there before the yes, and the yes isn't given for them. */
function Agree({ state, flow }: Props) {
  const [{ words: copy, langs }] = useLanguage()
  const { hasAgreed, lent, doing } = state
  const isGoing = doing === 'lending'
  const [say, lang] = lent ? [copy.lend.change, langs.lend.change] : [copy.lend.go, langs.lend.go]
  return (
    <section className="stack">
      <h2 lang={langs.lend.agree}>{copy.lend.agree}</h2>
      <ol className="steps promises">
        {VOICE_PROMISES.map((promise) => (
          <li key={promise} lang={langs.lend.promises[promise]} data-step="voice.promise">
            <span>{copy.lend.promises[promise]}</span>
          </li>
        ))}
      </ol>
      <button
        className="option"
        role="checkbox"
        aria-checked={hasAgreed}
        disabled={isGoing}
        onClick={() => {
          flow.agree(!hasAgreed)
        }}
        lang={langs.lend.yes}
        data-step="voice.agree"
      >
        <span className="row">
          <span className="tick" aria-hidden="true">
            {hasAgreed && '✓'}
          </span>
          <b className="grow">{copy.lend.yes}</b>
        </span>
      </button>
      <button
        className="press"
        disabled={!isReadyToLend(state)}
        onClick={() => void flow.lend()}
        lang={isGoing ? undefined : lang}
        data-step="voice.lend"
      >
        {isGoing ? copy.lend.going : say}
      </button>
    </section>
  )
}
