import type { AskState, Stopped, useAsk } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import type { Said } from '../copy'
import { atTime } from '../../../web-grey/src/dates'
import { Opens, StoppedNote, StopTroubleNote } from '../parts/calm'
import { CheckNote } from '../parts/check-note'
import { Page } from '../parts/page'
import { ShareLink } from '../parts/share-link'
import { figureOf } from '../puppets/who'
import { Link } from '../../../web-grey/src/router'

type Flow = ReturnType<typeof useAsk>[1]
type Sent = Extract<AskState, { show: 'sent' }>

/** The link for Appa. */
export function SentScreen({ state, flow }: { state: Sent; flow: Flow }) {
  const copy = useWords()
  const { reach, check, opensAt, stopping } = state
  const stop = () => void flow.stopQuestion()
  const isWaiting = opensAt !== null
  return (
    <Page
      title={isWaiting ? copy.calm.title : titleOf(state, copy)}
      quiet={isWaiting}
      who={isWaiting ? undefined : whoIs(state)}
    >
      <CheckNote check={check} about="question" />
      {isWaiting && <Opens at={opensAt} isStopping={stopping.is === 'working'} stop={stop} />}
      <StopTroubleNote why={stopping.is === 'refused' ? stopping.why : null} again={stop} />
      {reach === 'link' && <PassOn state={state} />}
      {reach === 'joined' && !isWaiting && <p className="soft">{copy.sent.joined}</p>}
      {reach === 'must_join' && <Invite state={state} flow={flow} />}
      <Link to="/" className="word">
        {copy.sent.done}
      </Link>
    </Page>
  )
}

const whoIs = ({ who }: Sent) => figureOf({ id: who.personId, callName: who.name })

function titleOf({ reach, who: { name } }: Sent, { sent }: Said): string {
  return reach === 'must_join' ? sent.mustJoin.title({ name }) : sent.title[reach]({ name })
}

function PassOn({ state: { who, linkUrl, check, opensAt } }: { state: Sent }) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <>
      {opensAt !== null && <p lang={langs.calm.link}>{copy.calm.link({ time: atTime(opensAt) })}</p>}
      {check?.status !== 'held' && (
        <ShareLink url={linkUrl} text={copy.sent.shareText({ name: who.name })} by="sent" step="ask.link" />
      )}
      <ol className="steps">
        {copy.sent.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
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
      <button className="press" disabled={isMaking} onClick={() => void flow.invite()}>
        {isMaking ? making : invite}
      </button>
    </>
  )
}

/** The question isn't there any more, and its link leads nowhere. */
export function StoppedScreen({ how }: { how: Stopped }) {
  const copy = useWords()
  return (
    <Page title={copy.mine.gone.title} quiet>
      <StoppedNote how={how} />
      <Link to="/" className="press">
        {copy.sent.done}
      </Link>
    </Page>
  )
}
