import type { Thread, ThreadId } from '@anvaya/shared'
import { nameIn, useTell } from '../../../web/src/flows'
import type { TellState } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import type { Said } from '../copy'
import { CheckNote } from '../parts/check-note'
import { MayAi } from '../parts/may-ai'
import { NotNow, Page } from '../parts/page'
import { SignInForm } from '../parts/sign-in-form'
import { PlayButton, SoundTrouble } from '../parts/sound'
import { Talk } from '../parts/talk'
import { Link } from '../router'
import { GatheringScreen } from './gathering'

type Flow = ReturnType<typeof useTell>[1]
type Telling = Extract<TellState, { show: 'question' }>
type Sent = Extract<TellState, { show: 'sent' }>

const whoAsked = ({ members, thread }: Telling | Sent, copy: Said) => nameIn(members, thread.askedBy) ?? copy.somebody

/** For somebody who was asked, and has an account. */
export function TellScreen({ threadId }: { threadId: ThreadId }) {
  const [state, flow] = useTell(threadId)
  if (state.show === 'question') return <Tell state={state} flow={flow} />
  if (state.show === 'sent') return <Thanks state={state} />
  if (state.show === 'nothing_to_tell') return <GatheringScreen threadId={threadId} />
  return <NotNow show={state.show} again={() => void flow.open()} />
}

function Tell({ state, flow }: { state: Telling; flow: Flow }) {
  const [{ words: copy, langs }] = useLanguage()
  const { recorder, aiAllowed, mayAskAi, sending, trouble } = state
  const from = whoAsked(state, copy)
  const talking = {
    ...{ record: flow.record, stop: flow.stop, quiet: flow.quiet },
    playBack: () => void flow.playMine(),
    recordAgain: () => void flow.recordAgain(),
  }
  return (
    <Page title={copy.answer.asks({ from })} back="/" className="for-elders">
      <TheQuestion state={state} flow={flow} />
      <Talk {...state} part="answer" idle={copy.answer.idle} flow={talking} />
      {recorder.is === 'recorded' && (
        <>
          {mayAskAi && <MayAi allowed={aiAllowed} choose={flow.allowAi} />}
          {!mayAskAi && (
            <p className="small soft" lang={langs.tell.aiKnown}>
              {copy.tell.aiKnown}
            </p>
          )}
          <Trouble trouble={trouble} flow={flow} />
          {trouble !== 'check_needed' && (
            <div className="col tight">
              {aiAllowed === null && (
                <p className="small soft" lang={langs.answer.chooseFirst}>
                  {copy.answer.chooseFirst}
                </p>
              )}
              <button
                className="big"
                disabled={aiAllowed === null || sending}
                onClick={() => void flow.send()}
                data-step="answer.send"
              >
                {sending ? copy.ask.sending : copy.answer.send({ name: from })}
              </button>
            </div>
          )}
        </>
      )}
    </Page>
  )
}

function TheQuestion({ state, flow }: { state: Telling; flow: Flow }) {
  const copy = useWords()
  const { hasAudio, text, readAloud, forChild } = state.question
  const words = readAloud?.text ?? text
  return (
    <div className="card" data-step="answer.question">
      <div className="row">
        {(hasAudio || readAloud) && <Hear isOriginal={hasAudio} state={state} flow={flow} />}
        <p className={`grow ${words ? 'quote' : ''}`}>{words ?? copy.listen.spoken}</p>
      </div>
      {forChild && <p className="small soft">{copy.forChild({ name: forChild.name })}</p>}
      {readAloud && <ByAi hasOriginal={hasAudio} flow={flow} />}
      <SoundTrouble sound={state.sound} what={hasAudio ? 'question' : 'read_aloud'} />
    </div>
  )
}

function Hear({ isOriginal, state: { sound }, flow }: { isOriginal: boolean; state: Telling; flow: Flow }) {
  const copy = useWords()
  return (
    <PlayButton
      sound={sound}
      what={isOriginal ? 'question' : 'read_aloud'}
      label={isOriginal ? copy.listen.hearQuestion : copy.answer.readAloud}
      play={() => void flow.playQuestion()}
      stop={flow.quiet}
    />
  )
}

function ByAi({ hasOriginal, flow }: { hasOriginal: boolean; flow: Flow }) {
  const copy = useWords()
  return (
    <>
      <p className="small soft">{copy.answer.byAi}</p>
      {hasOriginal && (
        <button className="plain" onClick={() => void flow.playReadAloud()}>
          {copy.answer.readAloud}
        </button>
      )}
    </>
  )
}

function Trouble({ trouble, flow }: { trouble: Telling['trouble']; flow: Flow }) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <>
      <p role="alert" lang={trouble ? langs.tell.trouble[trouble] : undefined}>
        {trouble && copy.tell.trouble[trouble]}
      </p>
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

const isForChild = ({ turns }: Thread) => turns.some(({ kind, forChild }) => kind === 'question' && forChild)

function Thanks({ state }: { state: Sent }) {
  const copy = useWords()
  const { check, thread } = state
  return (
    <Page title={copy.answer.thanks.title} className="for-elders">
      <p data-step="answer.thanks">
        {check && check.status !== 'fine'
          ? copy.tell.thanks.closed
          : copy.tell.thanks.open({ name: whoAsked(state, copy) })}
      </p>
      <CheckNote check={check} about="story" forChild={isForChild(thread)} />
      <div className="col end">
        <Link to={`/threads/${thread.id}`} className="big">
          {copy.tell.see}
        </Link>
        <Link to="/" className="plain">
          {copy.sent.done}
        </Link>
      </div>
    </Page>
  )
}
