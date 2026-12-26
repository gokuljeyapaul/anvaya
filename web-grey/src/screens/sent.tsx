import type { AskState, useAsk } from '../../../web/src/flows'
import { useWords } from '../copy'
import { CheckNote } from '../parts/check-note'
import { Page } from '../parts/page'
import { ShareLink } from '../parts/share-link'
import { Link } from '../router'

type Flow = ReturnType<typeof useAsk>[1]
type Sent = Extract<AskState, { show: 'sent' }>

/** The link for Appa. */
export function SentScreen({ state, flow }: { state: Sent; flow: Flow }) {
  const copy = useWords()
  const { who, reach, linkUrl, check } = state
  const title =
    reach === 'must_join' ? copy.sent.mustJoin.title({ name: who.name }) : copy.sent.title[reach]({ name: who.name })
  return (
    <Page title={title}>
      <CheckNote check={check} about="question" />
      {reach === 'link' && (
        <ol className="col">
          {copy.sent.steps.map((step, n) => (
            <li key={step} className="row">
              <span className="face small-face" aria-hidden="true">
                {n + 1}
              </span>
              <span className="grow">{step}</span>
            </li>
          ))}
        </ol>
      )}
      {reach === 'joined' && <p className="soft">{copy.sent.joined}</p>}
      {reach === 'link' && check?.status !== 'held' && (
        <ShareLink url={linkUrl} text={copy.sent.shareText({ name: who.name })} by="sent" step="ask.link" />
      )}
      {reach === 'must_join' && <Invite state={state} flow={flow} />}
      <Link to="/" className="plain">
        {copy.sent.done}
      </Link>
    </Page>
  )
}

function Invite({ state: { invitation, who }, flow }: { state: Sent; flow: Flow }) {
  const copy = useWords()
  const { text, invite, making, failed, emailed, shareText } = copy.sent.mustJoin
  if (invitation.is === 'ready') {
    if (invitation.linkUrl === null) return <p role="status">{emailed}</p>
    return <ShareLink url={invitation.linkUrl} text={shareText({ name: who.name })} by="invite" step="invite.link" />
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
