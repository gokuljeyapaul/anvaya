import type { Circle, CircleId, PersonId } from '@anvaya/shared'
import { useCircle } from '../../../web/src/flows'
import type { CirclePage } from '../../../web/src/flows'
import { en } from '../copy/en'
import { CheckNote } from '../parts/check-note'
import { Face } from '../parts/face'
import { NotNow, Page } from '../parts/page'
import { TimelineCard } from '../parts/timeline'
import { Link } from '../router'

export function CircleScreen({ circleId }: { circleId: CircleId }) {
  const [state, flow] = useCircle(circleId)
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, circle, timeline, more } = state.data
  return (
    <Page title={circle.name} back="/" bar>
      <CheckNote check={circle.check} words={en.check} />
      <People circle={circle} me={me.id} />
      <section className="col">
        <h2>{en.circle.happened}</h2>
        {timeline.length === 0 && <p className="soft">{en.circle.none}</p>}
        <ol className="col roomy">
          {timeline.map((item) => (
            <TimelineCard key={item.entry.id} item={item} circle={circle} me={me.id} />
          ))}
        </ol>
        <Older more={more} show={() => void flow.more()} />
      </section>
    </Page>
  )
}

function People({ circle: { id: circleId, members }, me }: { circle: Circle; me: PersonId }) {
  // Only for comfort. The backend decides who may.
  const mayInvite = members.some(({ id, role }) => id === me && role === 'core')
  return (
    <section className="col">
      <h2>{en.circle.people}</h2>
      <ul className="people">
        {members.map(({ id, name, callName, joined }) => (
          <li key={id}>
            <Face name={callName ?? name} size="large" />
            <b>{callName ?? name}</b>
            <span className="soft">{id === me ? en.circle.you : !joined && en.circle.notJoined}</span>
          </li>
        ))}
      </ul>
      <Link to={`/post?circle=${circleId}`} className="big" data-step="post.open">
        {en.post.open}
      </Link>
      {members.length > 1 && (
        <Link to={`/ask?circle=${circleId}`} className="big quiet">
          {en.circle.ask}
        </Link>
      )}
      {mayInvite && (
        <Link to={`/circles/${circleId}/invite`} className="big quiet" data-step="invite.open">
          {en.invite.open}
        </Link>
      )}
    </section>
  )
}

function Older({ more, show }: { more: CirclePage['more']; show: () => void }) {
  if (more === 'none') return null
  const isLoading = more === 'loading'
  return (
    <>
      <p role="alert">{more === 'failed' && en.circle.olderFailed}</p>
      <button className="big quiet" disabled={isLoading} onClick={show} data-step="circle.older">
        {isLoading ? en.circle.loadingOlder : en.circle.older}
      </button>
    </>
  )
}
