import type { Thread, ThreadId } from '@anvaya/shared'
import { nameIn, useTell } from '../../../web/src/flows'
import type { TellState } from '../../../web/src/flows'
import { en } from '../copy/en'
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

const whoAsked = ({ members, thread }: Telling | Sent) => nameIn(members, thread.askedBy) ?? en.somebody

/** For somebody who was asked, and has an account. */
export function TellScreen({ threadId }: { threadId: ThreadId }) {
  const [state, flow] = useTell(threadId)
  if (state.show === 'question') return <Tell state={state} flow={flow} />
  if (state.show === 'sent') return <Thanks state={state} />
  if (state.show === 'nothing_to_tell') return <GatheringScreen threadId={threadId} />
  return <NotNow show={state.show} again={() => void flow.open()} />
}

function Tell({ state, flow }: { state: Telling; flow: Flow }) {
  const { recorder, aiAllowed, mayAskAi, sending, trouble } = state
  const from = whoAsked(state)
  const talking = {
    ...{ record: flow.record, stop: flow.stop, quiet: flow.quiet },
    playBack: () => void flow.playMine(),
    recordAgain: () => void flow.recordAgain(),
  }
  return (
    <Page title={en.answer.asks(from)} back="/" className="for-elders">
      <TheQuestion state={state} flow={flow} />
      <Talk {...state} part="answer" idle={en.answer.idle} flow={talking} />
      {recorder.is === 'recorded' && (
        <>
          {mayAskAi && <MayAi allowed={aiAllowed} choose={flow.allowAi} />}
          {!mayAskAi && <p className="small soft">{en.tell.aiKnown}</p>}
          <Trouble trouble={trouble} flow={flow} />
          {trouble !== 'check_needed' && (
            <div className="col tight">
              {aiAllowed === null && <p className="small soft">{en.answer.chooseFirst}</p>}
              <button
                className="big"
                disabled={aiAllowed === null || sending}
                onClick={() => void flow.send()}
                data-step="answer.send"
              >
                {sending ? en.ask.sending : en.answer.send(from)}
              </button>
            </div>
          )}
        </>
      )}
    </Page>
  )
}

function TheQuestion({ state, flow }: { state: Telling; flow: Flow }) {
  const { hasAudio, text, readAloud, forChild } = state.question
  const words = readAloud?.text ?? text
  return (
    <div className="card" data-step="answer.question">
      <div className="row">
        {(hasAudio || readAloud) && <Hear isOriginal={hasAudio} state={state} flow={flow} />}
        <p className={`grow ${words ? 'quote' : ''}`}>{words ?? en.listen.spoken}</p>
      </div>
      {forChild && <p className="small soft">{en.forChild(forChild.name)}</p>}
      {readAloud && <ByAi hasOriginal={hasAudio} flow={flow} />}
      <SoundTrouble sound={state.sound} what={hasAudio ? 'question' : 'read_aloud'} />
    </div>
  )
}

function Hear({ isOriginal, state: { sound }, flow }: { isOriginal: boolean; state: Telling; flow: Flow }) {
  return (
    <PlayButton
      sound={sound}
      what={isOriginal ? 'question' : 'read_aloud'}
      label={isOriginal ? en.listen.hearQuestion : en.answer.readAloud}
      play={() => void flow.playQuestion()}
      stop={flow.quiet}
    />
  )
}

function ByAi({ hasOriginal, flow }: { hasOriginal: boolean; flow: Flow }) {
  return (
    <>
      <p className="small soft">{en.answer.byAi}</p>
      {hasOriginal && (
        <button className="plain" onClick={() => void flow.playReadAloud()}>
          {en.answer.readAloud}
        </button>
      )}
    </>
  )
}

function Trouble({ trouble, flow }: { trouble: Telling['trouble']; flow: Flow }) {
  return (
    <>
      <p role="alert">{trouble && en.tell.trouble[trouble]}</p>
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

const isForChild = ({ turns }: Thread) => turns.some(({ kind, forChild }) => kind === 'question' && forChild)

function Thanks({ state }: { state: Sent }) {
  const { check, thread } = state
  return (
    <Page title={en.answer.thanks.title} className="for-elders">
      <p data-step="answer.thanks">
        {check && check.status !== 'fine' ? en.tell.thanks.closed : en.tell.thanks.open(whoAsked(state))}
      </p>
      <CheckNote check={check} words={en.tell.check} forChild={isForChild(thread)} />
      <div className="col end">
        <Link to={`/threads/${thread.id}`} className="big">
          {en.tell.see}
        </Link>
        <Link to="/" className="plain">
          {en.sent.done}
        </Link>
      </div>
    </Page>
  )
}
