import type { ThreadId } from '@anvaya/shared'
import { useEffect, useState } from 'react'
import { isReadyToAdd, nameIn, useSide } from '../../../web/src/flows'
import type { SideState } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { Icon } from '../parts/icons'
import { MayAi } from '../parts/may-ai'
import { NotNow, Page } from '../parts/page'
import { SignInForm } from '../parts/sign-in-form'
import { Talk } from '../parts/talk'
import { goTo } from '../router'

type Flow = ReturnType<typeof useSide>[1]
type Writing = Extract<SideState, { show: 'writing' }>

export function SideScreen({ threadId }: { threadId: ThreadId }) {
  const [state, flow] = useSide(threadId)
  const mine = state.show === 'sent' ? state.threadId : null
  useEffect(() => {
    if (mine) goTo(`/threads/${mine}?added`, { instead: true })
  }, [mine])
  if (state.show === 'writing') return <Add state={state} flow={flow} />
  if (state.show === 'sent') return null
  return <NotNow show={state.show} again={() => void flow.open()} />
}

function Add({ state, flow }: { state: Writing; flow: Flow }) {
  const copy = useWords()
  const [isWriting, setIsWriting] = useState(false)
  const { thread, members, recorder, words, mayAskAi, aiAllowed } = state
  return (
    <Page title={copy.side.title} back={`/threads/${thread.id}`}>
      <p className="soft">{copy.side.to({ name: nameIn(members, thread.teller) ?? copy.somebody })}</p>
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
          data-step="side.write"
        >
          <Icon name="pen" />
          {copy.ask.write}
        </button>
      </div>
      {isWriting ? (
        <label className="col tight">
          <span className="small soft">{copy.side.words}</span>
          <textarea
            className="field"
            maxLength={1000}
            placeholder={copy.side.placeholder}
            value={words}
            onChange={({ target }) => {
              flow.write(target.value)
            }}
            data-step="side.words"
          />
          {recorder.is === 'recorded' && <span className="small soft">{copy.ask.spokenFirst}</span>}
        </label>
      ) : (
        <Talk {...state} part="side" idle={copy.side.idle} flow={flow} />
      )}
      {recorder.is === 'recorded' && mayAskAi && <MayAi allowed={aiAllowed} choose={flow.allowAi} part="side" />}
      <Send state={state} flow={flow} />
    </Page>
  )
}

function Send({ state, flow }: { state: Writing; flow: Flow }) {
  const [{ words: copy, langs }] = useLanguage()
  const { trouble, sending, soundsLikeItsOwn } = state
  const cannot = sending || !isReadyToAdd(state)
  return (
    <div className="col end">
      <p role="alert">{trouble && copy.side.trouble[trouble]}</p>
      {trouble === 'signed_out' && <SignInForm done={() => void flow.send()} />}
      {trouble === 'check_needed' && (
        <>
          <p className="small soft" lang={langs.ask.checkFirst}>
            {copy.ask.checkFirst}
          </p>
          <button className="big" lang={langs.ask.agree} onClick={() => void flow.agree()} data-step="side.agree">
            {copy.ask.agree}
          </button>
        </>
      )}
      {soundsLikeItsOwn && (
        <div className="card" role="status">
          <p>{copy.side.hint}</p>
          <button className="big quiet" disabled={cannot} onClick={() => void flow.sendHere()} data-step="side.here">
            {copy.side.here}
          </button>
          <button
            className="big quiet"
            disabled={cannot}
            onClick={() => void flow.sendAsItsOwn()}
            data-step="side.its-own"
          >
            {copy.side.itsOwn}
          </button>
        </div>
      )}
      {!soundsLikeItsOwn && trouble !== 'check_needed' && (
        <button className="big" disabled={cannot} onClick={() => void flow.send()} data-step="side.send">
          {sending ? copy.side.sending : copy.side.send}
        </button>
      )}
    </div>
  )
}
