import { useState } from 'react'
import { useAnswer, useSecret } from '../../../web/src/flows'
import type { AnswerState } from '../../../web/src/flows'
import { en } from '../copy/en'
import { NotNow, Page } from '../parts/page'
import { isOn, PlayButton, SoundTrouble } from '../parts/sound'
import { Talk } from '../parts/talk'

type Flow = ReturnType<typeof useAnswer>[1]
type Telling = Extract<AnswerState, { show: 'question' }>

/** The most important screen: large, spoken, and without an account. */
export function AnswerScreen() {
  const secret = useSecret()
  return secret === null ? <Closed /> : <Answer key={secret} secret={secret} />
}

function Closed({ children }: { children?: React.ReactNode }) {
  return (
    <Page title={en.answer.unusable.title} className="for-elders">
      <p>{en.answer.unusable.text}</p>
      {children}
    </Page>
  )
}

function Answer({ secret }: { secret: string }) {
  const [state, flow] = useAnswer(secret)
  const [hasOpened, setHasOpened] = useState(false)
  if (state.show === 'question') {
    if (hasOpened || state.recorder.is === 'recorded') return <Tell state={state} flow={flow} />
    const open = () => {
      setHasOpened(true)
      void flow.playQuestion()
    }
    return <Hello state={state} open={open} />
  }
  if (state.show === 'link_unusable') {
    return (
      <Closed>
        <Mine state={state} flow={flow} />
      </Closed>
    )
  }
  if (state.show === 'loading' || state.show === 'offline' || state.show === 'failed') {
    return <NotNow show={state.show} again={() => void flow.open()} />
  }
  return <After state={state} flow={flow} />
}

function Hello({ state: { question, sound }, open }: { state: Telling; open: () => void }) {
  const { name, rest } = en.answer.hello(question.tellerName, question.askedBy)
  // Typed, and without a yes to AI nobody reads it aloud. So don't promise a sound.
  const isSilent = question.question !== null && !question.originalUrl && !question.readAloudUrl
  const label = isSilent ? en.answer.see : en.answer.open
  const heading = (
    <>
      {name}
      <br />
      {rest}
    </>
  )
  return (
    <Page title={`${name} ${rest}`} heading={heading} className="for-elders middle">
      <div className="col middle" style={{ margin: 'auto' }}>
        <PlayButton round sound={sound} what="question" label={label} play={open} stop={open} step="answer.open" />
        <b>{label}</b>
        <p className="soft" data-needs-backend={en.answer.needsVoice}>
          {isSilent ? en.answer.seeHint : en.answer.openHint}
        </p>
      </div>
    </Page>
  )
}

function Tell({ state, flow }: { state: Telling; flow: Flow }) {
  const { question, recorder, aiAllowed } = state
  const talking = {
    ...{ record: flow.record, stop: flow.stop, quiet: flow.quiet },
    playBack: () => void flow.playMine(),
    recordAgain: () => void flow.recordAgain(),
  }
  return (
    <Page title={en.answer.asks(question.askedBy)} className="for-elders">
      <TheQuestion state={state} flow={flow} />
      {recorder.is !== 'recorded' && <p className="small">{en.ask.checkFirst}</p>}
      <Talk {...state} part="answer" idle={en.answer.idle} flow={talking} />
      {recorder.is === 'recorded' && (
        <>
          <MayAi allowed={aiAllowed} choose={flow.allowAi} />
          <div className="col tight">
            {aiAllowed === null && <p className="small soft">{en.answer.chooseFirst}</p>}
            <button
              className="big"
              disabled={aiAllowed === null}
              onClick={() => void flow.send()}
              data-step="answer.send"
            >
              {en.answer.send(question.askedBy)}
            </button>
          </div>
        </>
      )}
    </Page>
  )
}

function TheQuestion({ state: { question, sound }, flow }: { state: Telling; flow: Flow }) {
  const { originalUrl, readAloudUrl, language, question: words } = question
  const isOnlyByAi = !originalUrl && readAloudUrl !== null
  const what = isOnlyByAi ? 'read_aloud' : 'question'
  // A recording that is still being cleaned has no address yet, but it will.
  const hasSound = [originalUrl, readAloudUrl].some((url) => url !== null) || words === null
  return (
    <div className="card" data-step="answer.question">
      <div className="row">
        {hasSound && (
          <PlayButton
            sound={sound}
            what={what}
            label={isOnlyByAi ? en.answer.readAloud : en.answer.again}
            play={() => void flow.playQuestion()}
            stop={flow.quiet}
          />
        )}
        <Words words={words} language={language} isPlaying={isOn(sound, what)} />
      </div>
      {readAloudUrl && <p className="small soft">{en.answer.byAi}</p>}
      {originalUrl && readAloudUrl && (
        <button className="plain" onClick={() => void flow.playReadAloud()}>
          {en.answer.readAloud}
        </button>
      )}
      <SoundTrouble sound={sound} what={what} />
    </div>
  )
}

function Words({ words, language, isPlaying }: { words: string | null; language: string; isPlaying: boolean }) {
  if (words === null) return <p className="grow">{isPlaying ? en.answer.playing : en.answer.onlySpoken}</p>
  return (
    <p className="grow quote" lang={language}>
      {words}
    </p>
  )
}

function MayAi({ allowed, choose }: { allowed: boolean | null; choose: (allowed: boolean) => void }) {
  return (
    <div role="group" aria-labelledby="may-ai" className="card">
      <b id="may-ai">{en.answer.ai}</b>
      <p className="small">{en.answer.aiNote}</p>
      <div className="yes-or-no">
        {[true, false].map((answer) => (
          <button
            key={String(answer)}
            aria-pressed={allowed === answer}
            className="chip"
            onClick={() => {
              choose(answer)
            }}
            data-step={answer ? 'answer.ai-yes' : 'answer.ai-no'}
          >
            {answer ? en.answer.yes : en.answer.no}
          </button>
        ))}
      </div>
    </div>
  )
}

type Sending = Extract<AnswerState, { show: 'sending' | 'kept' | 'refused' | 'sent' }>

/** Once he has pressed "Send". He can hear his own story in all of it. */
function After({ state, flow }: { state: Sending; flow: Flow }) {
  if (state.show === 'sent') {
    const { title, text } = en.answer.thanks
    return (
      <Page title={title} className="for-elders">
        <p data-step="answer.thanks">{text(state.question?.askedBy ?? en.answer.whoAsked)}</p>
        <Mine state={state} flow={flow} />
      </Page>
    )
  }
  const { title, text } = en.answer[state.show]
  return (
    <Page title={title} className="for-elders">
      <p>{text}</p>
      <Mine state={state} flow={flow} />
      {state.show === 'kept' && (
        <button className="big end" onClick={() => void flow.sendNow()}>
          {en.answer.kept.now}
        </button>
      )}
    </Page>
  )
}

function Mine({ state: { mine, sound }, flow }: { state: AnswerState; flow: Flow }) {
  if (!mine) return null
  return (
    <div className="card">
      <div className="row">
        <PlayButton
          sound={sound}
          what="mine"
          label={en.recording.play}
          play={() => void flow.playMine()}
          stop={flow.quiet}
        />
        <span className="grow">{en.recording.play}</span>
      </div>
      <SoundTrouble sound={sound} what="mine" />
    </div>
  )
}
