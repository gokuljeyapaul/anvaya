import { useState } from 'react'
import { useAnswer, useSecret } from '../../../web/src/flows'
import type { AnswerState, PagePart } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { Icon } from '../parts/icons'
import { MayAi } from '../parts/may-ai'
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
  const copy = useWords()
  return (
    <Page title={copy.answer.unusable.title} className="for-elders">
      <p>{copy.answer.unusable.text}</p>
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
    return <Hello state={state} open={open} flow={flow} />
  }
  if (state.show === 'link_unusable') {
    return (
      <Closed>
        <Mine state={state} flow={flow} />
      </Closed>
    )
  }
  if (state.show === 'being_checked') return <BeingChecked again={() => void flow.open()} />
  if (state.show === 'loading' || state.show === 'offline' || state.show === 'failed') {
    return <NotNow show={state.show} again={() => void flow.open()} />
  }
  return <After state={state} flow={flow} />
}

/** The link is good. What is asked with it is only looked at once more. */
function BeingChecked({ again }: { again: () => void }) {
  const [{ words: copy, langs }] = useLanguage()
  const { title, text } = copy.answer.beingChecked
  return (
    <Page title={title} heading={<span lang={langs.answer.beingChecked.title}>{title}</span>} className="for-elders">
      <p lang={langs.answer.beingChecked.text}>{text}</p>
      <button className="big end" onClick={again}>
        {copy.tryAgain}
      </button>
    </Page>
  )
}

function Hello({ state, open, flow }: { state: Telling; open: () => void; flow: Flow }) {
  const [{ words: copy, langs }] = useLanguage()
  const { question, sound } = state
  const name = copy.answer.hello.name({ name: question.tellerName })
  const rest = copy.answer.hello.rest({ from: question.askedBy })
  // Typed, and without a yes to AI nobody reads it aloud. So don't promise a sound.
  const isSilent = question.question !== null && !question.originalUrl && !question.readAloudUrl
  const label = isSilent ? copy.answer.see : copy.answer.open
  const heading = (
    <>
      {name}
      <br />
      {rest}
    </>
  )
  return (
    <Page title={`${name} ${rest}`} heading={heading} className="for-elders middle hello">
      <PlayButton round sound={sound} what="question" label={label} play={open} stop={open} step="answer.open" />
      <p>{isSilent ? copy.answer.seeHint : copy.answer.openHint}</p>
      <HearPage part={isSilent ? 'see' : 'open'} state={state} flow={flow} />
      {/* Here, because it has to be said before he can record, and the next page is hard enough. */}
      <p className="small soft end" lang={langs.answer.checkFirst} data-step="answer.what-is-checked">
        {copy.answer.checkFirst}
      </p>
    </Page>
  )
}

/** What this page says, for somebody who doesn't read. Nothing until a fluent reader has checked their language. */
function HearPage({ part, state: { sound }, flow }: { part: PagePart; state: AnswerState; flow: Flow }) {
  const page = flow.pageToHear(part)
  if (!page) return null
  const on = isOn(sound, 'page')
  return (
    <div className="col tight">
      <button
        className="big quiet"
        lang={page.language}
        onClick={on ? flow.quiet : () => void flow.hearPage(part)}
        data-step="answer.hear-page"
      >
        <Icon name={on ? 'stop' : 'play'} />
        {page.hear}
      </button>
      <span className="small soft middle" lang={page.language}>
        {page.byAi}
      </span>
      <SoundTrouble sound={sound} what="page" />
    </div>
  )
}

function Tell({ state, flow }: { state: Telling; flow: Flow }) {
  const [{ words: copy, langs }] = useLanguage()
  const { question, recorder, aiAllowed } = state
  const talking = {
    ...{ record: flow.record, stop: flow.stop, quiet: flow.quiet },
    playBack: () => void flow.playMine(),
    recordAgain: () => void flow.recordAgain(),
  }
  return (
    <Page title={copy.answer.asks({ from: question.askedBy })} className="for-elders">
      <TheQuestion state={state} flow={flow} />
      <Talk {...state} part="answer" idle={copy.answer.idle} flow={talking} />
      <HearPage part={recorder.is === 'recorded' ? 'ask_ai' : 'talk'} state={state} flow={flow} />
      {recorder.is === 'recorded' && (
        <>
          <MayAi allowed={aiAllowed} choose={flow.allowAi} />
          <div className="col tight">
            {aiAllowed === null && (
              <p className="small soft" lang={langs.answer.chooseFirst}>
                {copy.answer.chooseFirst}
              </p>
            )}
            <button
              className="big"
              disabled={aiAllowed === null}
              onClick={() => void flow.send()}
              data-step="answer.send"
            >
              {copy.answer.send({ name: question.askedBy })}
            </button>
          </div>
        </>
      )}
    </Page>
  )
}

function TheQuestion({ state: { question, sound }, flow }: { state: Telling; flow: Flow }) {
  const copy = useWords()
  const { originalUrl, readAloudUrl, language, question: words, forChild } = question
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
            label={isOnlyByAi ? copy.answer.readAloud : copy.answer.again}
            play={() => void flow.playQuestion()}
            stop={flow.quiet}
          />
        )}
        <Words words={words} language={language} isPlaying={isOn(sound, what)} />
      </div>
      {forChild && <p className="small soft">{copy.forChild({ name: forChild.name })}</p>}
      {readAloudUrl && <p className="small soft">{copy.answer.byAi}</p>}
      {originalUrl && readAloudUrl && (
        <button className="plain" onClick={() => void flow.playReadAloud()}>
          {copy.answer.readAloud}
        </button>
      )}
      <SoundTrouble sound={sound} what={what} />
    </div>
  )
}

function Words({ words, language, isPlaying }: { words: string | null; language: string; isPlaying: boolean }) {
  const copy = useWords()
  if (words === null) return <p className="grow">{isPlaying ? copy.answer.playing : copy.answer.onlySpoken}</p>
  return (
    <p className="grow quote" lang={language}>
      {words}
    </p>
  )
}

type Sending = Extract<AnswerState, { show: 'sending' | 'kept' | 'refused' | 'sent' }>

/** Once he has pressed "Send". He can hear his own story in all of it. */
function After({ state, flow }: { state: Sending; flow: Flow }) {
  const copy = useWords()
  if (state.show === 'sent') {
    const { title, text } = copy.answer.thanks
    return (
      <Page title={title} className="for-elders">
        <p data-step="answer.thanks">{text({ name: state.question?.askedBy ?? copy.answer.whoAsked })}</p>
        <HearPage part="thanks" state={state} flow={flow} />
        <Mine state={state} flow={flow} />
      </Page>
    )
  }
  const { title, text } = copy.answer[state.show]
  return (
    <Page title={title} className="for-elders">
      <p>{text}</p>
      <Mine state={state} flow={flow} />
      {state.show === 'kept' && (
        <button className="big end" onClick={() => void flow.sendNow()}>
          {copy.answer.kept.now}
        </button>
      )}
    </Page>
  )
}

function Mine({ state: { mine, sound }, flow }: { state: AnswerState; flow: Flow }) {
  const copy = useWords()
  if (!mine) return null
  return (
    <div className="card">
      <div className="row">
        <PlayButton
          sound={sound}
          what="mine"
          label={copy.recording.play}
          play={() => void flow.playMine()}
          stop={flow.quiet}
        />
        <span className="grow">{copy.recording.play}</span>
      </div>
      <SoundTrouble sound={sound} what="mine" />
    </div>
  )
}
