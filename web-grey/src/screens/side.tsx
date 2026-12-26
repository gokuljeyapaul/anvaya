import type { ThreadId } from '@anvaya/shared'
import { useState } from 'react'
import { isReadyToAdd, nameIn, useSide } from '../../../web/src/flows'
import type { SideState } from '../../../web/src/flows'
import { en } from '../copy/en'
import { CheckNote } from '../parts/check-note'
import { Icon } from '../parts/icons'
import { MayAi } from '../parts/may-ai'
import { NotNow, Page } from '../parts/page'
import { SignInForm } from '../parts/sign-in-form'
import { Talk } from '../parts/talk'
import { Link } from '../router'

type Flow = ReturnType<typeof useSide>[1]
type Writing = Extract<SideState, { show: 'writing' }>
type Sent = Extract<SideState, { show: 'sent' }>

export function SideScreen({ threadId }: { threadId: ThreadId }) {
  const [state, flow] = useSide(threadId)
  if (state.show === 'writing') return <Add state={state} flow={flow} />
  if (state.show === 'sent') return <Added state={state} />
  return <NotNow show={state.show} again={() => void flow.open()} />
}

function Add({ state, flow }: { state: Writing; flow: Flow }) {
  const [isWriting, setIsWriting] = useState(false)
  const { thread, members, recorder, words, mayAskAi, aiAllowed } = state
  return (
    <Page title={en.side.title} back={`/threads/${thread.id}`}>
      <p className="soft">{en.side.to(nameIn(members, thread.teller) ?? en.somebody)}</p>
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
          data-step="side.write"
        >
          <Icon name="pen" />
          {en.ask.write}
        </button>
      </div>
      {isWriting ? (
        <label className="col tight">
          <span className="small soft">{en.side.words}</span>
          <textarea
            className="field"
            maxLength={1000}
            placeholder={en.side.placeholder}
            value={words}
            onChange={({ target }) => {
              flow.write(target.value)
            }}
            data-step="side.words"
          />
          {recorder.is === 'recorded' && <span className="small soft">{en.ask.spokenFirst}</span>}
        </label>
      ) : (
        <Talk {...state} part="side" idle={en.side.idle} flow={flow} />
      )}
      {recorder.is === 'recorded' && mayAskAi && <MayAi allowed={aiAllowed} choose={flow.allowAi} part="side" />}
      <Send state={state} flow={flow} />
    </Page>
  )
}

function Send({ state, flow }: { state: Writing; flow: Flow }) {
  const { trouble, sending, soundsLikeItsOwn } = state
  const cannot = sending || !isReadyToAdd(state)
  return (
    <div className="col end">
      <p role="alert">{trouble && en.side.trouble[trouble]}</p>
      {trouble === 'signed_out' && <SignInForm done={() => void flow.send()} />}
      {trouble === 'check_needed' && (
        <>
          <p className="small soft">{en.ask.checkFirst}</p>
          <button className="big" onClick={() => void flow.agree()} data-step="side.agree">
            {en.ask.agree}
          </button>
        </>
      )}
      {soundsLikeItsOwn && (
        <div className="card" role="status">
          <p>{en.side.hint}</p>
          <button className="big quiet" disabled={cannot} onClick={() => void flow.sendHere()} data-step="side.here">
            {en.side.here}
          </button>
          <button
            className="big quiet"
            disabled={cannot}
            onClick={() => void flow.sendAsItsOwn()}
            data-step="side.its-own"
          >
            {en.side.itsOwn}
          </button>
        </div>
      )}
      {!soundsLikeItsOwn && trouble !== 'check_needed' && (
        <button className="big" disabled={cannot} onClick={() => void flow.send()} data-step="side.send">
          {sending ? en.side.sending : en.side.send}
        </button>
      )}
    </div>
  )
}

function Added({ state: { check, isItsOwn, threadId } }: { state: Sent }) {
  const isOpen = check === null || check.status === 'fine'
  return (
    <Page title={isOpen ? en.side.sent[isItsOwn ? 'itsOwn' : 'here'] : en.side.sent.held}>
      <CheckNote check={check} words={en.check} />
      <Link to={`/threads/${threadId}`} className="big end" data-step="side.done">
        {en.side.see}
      </Link>
    </Page>
  )
}
