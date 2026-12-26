import type { Circle, CircleId, PersonId } from '@anvaya/shared'
import { useCircle } from '../../../web/src/flows'
import { useWords } from '../copy'
import { CheckNote } from '../parts/check-note'
import { CirclesChildren } from '../parts/circles-children'
import { Face } from '../parts/face'
import { Older } from '../parts/older'
import { NotNow, Page } from '../parts/page'
import { WrongName, WrongTag } from '../parts/something-wrong'
import { tagOf } from '../parts/tag'
import { TimelineCard } from '../parts/timeline'
import { Link } from '../router'

export function CircleScreen({ circleId }: { circleId: CircleId }) {
  const copy = useWords()
  const [state, flow] = useCircle(circleId)
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, circle, children, timeline, more } = state.data
  return (
    <Page title={circle.name} back="/" bar>
      <CheckNote check={circle.check} />
      <People circle={circle} me={me.id} />
      <CirclesChildren circle={circle} items={children} me={me.id} />
      <section className="col">
        <h2>{copy.circle.happened}</h2>
        {timeline.length === 0 && <p className="soft">{copy.circle.none}</p>}
        <ol className="col roomy">
          {timeline.map((item) => (
            <TimelineCard key={item.entry.id} item={item} circle={circle} me={me.id} />
          ))}
        </ol>
        <Older more={more} show={() => void flow.more()} />
      </section>
      <WrongName kind="circle" id={circle.id} />
      <WrongTag circle={circle} me={me.id} />
    </Page>
  )
}

function People({ circle: { id: circleId, members }, me }: { circle: Circle; me: PersonId }) {
  const copy = useWords()
  // Only for comfort. The backend decides who may.
  const mayInvite = members.some(({ id, role }) => id === me && role === 'core')
  return (
    <section className="col">
      <h2>{copy.circle.people}</h2>
      <ul className="people">
        {members.map(({ id, name, callName, joined, tag }) => (
          <li key={id}>
            <Face name={callName ?? name} size="large" />
            <b>{callName ?? name}</b>
            <span className="soft">{id === me ? copy.circle.you : !joined && copy.circle.notJoined}</span>
            {tag && <span className="soft">{tagOf(tag, copy)}</span>}
          </li>
        ))}
      </ul>
      <Link to={`/post?circle=${circleId}`} className="big" data-step="post.open">
        {copy.post.open}
      </Link>
      {members.length > 1 && (
        <Link to={`/ask?circle=${circleId}`} className="big quiet">
          {copy.circle.ask}
        </Link>
      )}
      <Link to={`/circles/${circleId}/aloud`} className="big quiet" data-step="aloud.open">
        {copy.aloud.open}
      </Link>
      {mayInvite && (
        <Link to={`/circles/${circleId}/invite`} className="big quiet" data-step="invite.open">
          {copy.invite.open}
        </Link>
      )}
      <Link to={`/circles/${circleId}/who`} className="plain" data-step="tag.open">
        {copy.tag.open}
      </Link>
    </section>
  )
}
