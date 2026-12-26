import type { Check } from '@anvaya/shared'
import { useState } from 'react'
import { shareLink } from '../../../web/src/flows'
import type { AskState, Shared, useAsk } from '../../../web/src/flows'
import { en } from '../copy/en'
import { Page } from '../parts/page'
import { Link } from '../router'

type Flow = ReturnType<typeof useAsk>[1]
type Sent = Extract<AskState, { show: 'sent' }>

/** The link for Appa. */
export function SentScreen({ state, flow }: { state: Sent; flow: Flow }) {
  const { who, reach, linkUrl, check } = state
  const title = reach === 'must_join' ? en.sent.mustJoin.title(who.name) : en.sent.title[reach](who.name)
  return (
    <Page title={title}>
      {reach === 'link' && (
        <ol className="col">
          {en.sent.steps.map((step, n) => (
            <li key={step} className="row">
              <span className="face small-face" aria-hidden="true">
                {n + 1}
              </span>
              <span className="grow">{step}</span>
            </li>
          ))}
        </ol>
      )}
      {reach === 'joined' && <p className="soft">{en.sent.joined}</p>}
      {check && <CheckNote check={check} />}
      {reach === 'link' && check?.status !== 'held' && (
        <ShareLink url={linkUrl} text={en.sent.shareText(who.name)} note={en.sent.once} step="ask.link" />
      )}
      {reach === 'must_join' && <Invite state={state} flow={flow} />}
      <Link to="/" className="plain">
        {en.sent.done}
      </Link>
    </Page>
  )
}

function CheckNote({ check: { status, help } }: { check: Check }) {
  return (
    <>
      {status !== 'fine' && (
        <p role="status" className="card">
          {en.sent.check[status]}
        </p>
      )}
      {help && <p className="card">{en.sent.check.help}</p>}
    </>
  )
}

function Invite({ state: { invitation, who }, flow }: { state: Sent; flow: Flow }) {
  const { text, invite, making, failed, emailed, shareText } = en.sent.mustJoin
  if (invitation.is === 'ready') {
    if (invitation.linkUrl === null) return <p role="status">{emailed}</p>
    return <ShareLink url={invitation.linkUrl} text={shareText(who.name)} />
  }
  const isMaking = invitation.is === 'making'
  return (
    <>
      <p className="soft">{text}</p>
      <p role="alert">{invitation.is === 'failed' && failed}</p>
      <button className="big end" disabled={isMaking} onClick={() => void flow.invite()}>
        {isMaking ? making : invite}
      </button>
    </>
  )
}

function ShareLink({ url, text, note, step }: { url: string; text: string; note?: string; step?: string }) {
  const [shared, setShared] = useState<Shared>('closed')
  return (
    <>
      <label className="col tight">
        <span className="small soft">{en.sent.link}</span>
        <input
          className="field"
          readOnly
          value={url}
          onFocus={({ target }) => {
            target.select()
          }}
          data-step={step}
        />
        {note && <span className="small soft">{note}</span>}
      </label>
      <div className="col end">
        <p role="status">{en.sent.shared[shared]}</p>
        <button className="big" onClick={() => void shareLink(url, text).then(setShared)}>
          {en.sent.share}
        </button>
      </div>
    </>
  )
}
