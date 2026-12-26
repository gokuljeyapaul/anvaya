import type { AskState, useAsk } from '../../../web/src/flows'
import { en } from '../copy/en'
import { CheckNote } from '../parts/check-note'
import { Page } from '../parts/page'
import { ShareLink } from '../parts/share-link'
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
      {check && <CheckNote check={check} words={en.sent.check} />}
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

function Invite({ state: { invitation, who }, flow }: { state: Sent; flow: Flow }) {
  const { text, invite, making, failed, emailed, shareText } = en.sent.mustJoin
  if (invitation.is === 'ready') {
    if (invitation.linkUrl === null) return <p role="status">{emailed}</p>
    return <ShareLink url={invitation.linkUrl} text={shareText(who.name)} note={en.invite.once} step="invite.link" />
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
