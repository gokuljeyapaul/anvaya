import type { CircleId } from '@anvaya/shared'
import { useInvite } from '../../../web/src/flows'
import type { InviteState } from '../../../web/src/flows'
import { en } from '../copy/en'
import { languageFor } from '../languages'
import { NewcomerForm } from '../parts/newcomer'
import { NotNow, Page } from '../parts/page'
import { ShareLink } from '../parts/share-link'
import { Link } from '../router'

type Flow = ReturnType<typeof useInvite>[1]

export function InviteScreen({ circleId }: { circleId: CircleId }) {
  const [state, flow] = useInvite(circleId)
  if (state.show === 'form') return <Whom state={state} flow={flow} />
  if (state.show !== 'invited') return <NotNow show={state.show} again={() => void flow.open()} />
  const { name, linkUrl } = state
  return (
    <Page title={en.invite.done.title(name)}>
      {linkUrl === null ? (
        <p role="status">{en.invite.emailed}</p>
      ) : (
        <ShareLink url={linkUrl} text={en.invite.shareText(name)} note={en.invite.once} step="invite.link" />
      )}
      <div className="col tight">
        <button className="plain" onClick={flow.another}>
          {en.invite.another}
        </button>
        <Link to="/" className="plain">
          {en.sent.done}
        </Link>
      </div>
    </Page>
  )
}

function Whom({ state, flow }: { state: Extract<InviteState, { show: 'form' }>; flow: Flow }) {
  const { circle, notJoined, sending, trouble } = state
  return (
    <Page title={en.invite.title} back={`/circles/${circle.id}`}>
      <p className="soft">{en.invite.into(circle.name)}</p>
      {notJoined.length > 0 && (
        <section className="col">
          <h2>{en.invite.here}</h2>
          <div className="chips">
            {notJoined.map((one) => (
              <button
                key={one.personId}
                className="chip"
                disabled={sending}
                onClick={() => void flow.inviteToTheirPlace(one)}
              >
                {en.invite.theirPlace(one.name)}
              </button>
            ))}
          </div>
          <h2>{en.invite.somebodyNew}</h2>
        </section>
      )}
      <NewcomerForm
        language={languageFor(navigator.languages)}
        trouble={trouble}
        sending={sending}
        words={en.invite}
        steps={{ name: 'invite.name', go: 'invite.go' }}
        send={(who) => void flow.invite(who)}
      />
    </Page>
  )
}
