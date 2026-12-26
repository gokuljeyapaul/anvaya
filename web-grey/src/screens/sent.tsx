import type { AskState, Stopped, useAsk } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import type { Said } from '../copy'
import { atTime } from '../dates'
import { Opens, StoppedNote, StopTroubleNote } from '../parts/calm'
import { CheckNote } from '../parts/check-note'
import { Page } from '../parts/page'
import { ShareLink } from '../parts/share-link'
import { Link } from '../router'

type Flow = ReturnType<typeof useAsk>[1]
type Sent = Extract<AskState, { show: 'sent' }>

/** The link for Appa. */
export function SentScreen({ state, flow }: { state: Sent; flow: Flow }) {
  const copy = useWords()
  const { reach, check, opensAt, stopping } = state
  const stop = () => void flow.stopQuestion()
  const isWaiting = opensAt !== null
  return (
    <Page title={isWaiting ? copy.calm.title : titleOf(state, copy)}>
      <CheckNote check={check} about="question" />
      {isWaiting && <Opens at={opensAt} isStopping={stopping.is === 'working'} stop={stop} />}
      <StopTroubleNote why={stopping.is === 'refused' ? stopping.why : null} again={stop} />
      {reach === 'link' && <PassOn state={state} />}
      {reach === 'joined' && !isWaiting && <p className="soft">{copy.sent.joined}</p>}
      {reach === 'must_join' && <Invite state={state} flow={flow} />}
      <Link to="/" className="plain">
        {copy.sent.done}
      </Link>
    </Page>
  )
}

function titleOf({ reach, who: { name } }: Sent, { sent }: Said): string {
  return reach === 'must_join' ? sent.mustJoin.title({ name }) : sent.title[reach]({ name })
}

function PassOn({ state: { who, linkUrl, check, opensAt } }: { state: Sent }) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <>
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
      {opensAt !== null && <p lang={langs.calm.link}>{copy.calm.link({ time: atTime(opensAt) })}</p>}
      {check?.status !== 'held' && (
        <ShareLink url={linkUrl} text={copy.sent.shareText({ name: who.name })} by="sent" step="ask.link" />
      )}
    </>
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

/** The question isn't there any more, and its link leads nowhere. */
export function StoppedScreen({ how }: { how: Stopped }) {
  const copy = useWords()
  return (
    <Page title={copy.mine.gone.title}>
      <StoppedNote how={how} />
      <Link to="/" className="big end">
        {copy.sent.done}
      </Link>
    </Page>
  )
}
