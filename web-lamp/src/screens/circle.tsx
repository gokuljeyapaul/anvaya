import type { Circle, CircleId, PersonId } from '@anvaya/shared'
import { useCircle } from '../../../web/src/flows'
import { Link } from '../../../web-grey/src/router'
import { useWords } from '../copy'
import { CheckNote } from '../parts/check-note'
import { NeedHelp } from '../parts/help'
import { Icon } from '../parts/icons'
import { Older } from '../parts/older'
import { NotNow, Page } from '../parts/page'
import { Thread } from '../parts/thread'
import { Puppet } from '../puppets/puppet'
import { figureOf } from '../puppets/who'

export function CircleScreen({ circleId }: { circleId: CircleId }) {
  const copy = useWords()
  const [state, flow] = useCircle(circleId)
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, circle, timeline, more } = state.data
  // Only for comfort. The backend decides who may.
  const mayInvite = circle.members.some(({ id, role }) => id === me.id && role === 'core')
  const foot = circle.members.length > 1 && (
    <Link to={`/ask?circle=${circleId}`} className="foot" data-step="home.ask">
      <Icon name="lamp" />
      {copy.circle.ask}
    </Link>
  )
  return (
    <Page title={circle.name} back="/" scene={<People circle={circle} me={me.id} />} foot={foot}>
      <CheckNote check={circle.check} />
      <div className="choices">
        <Link to={`/post?circle=${circleId}`} className="press other" data-step="post.open">
          {copy.post.open}
        </Link>
        {mayInvite && (
          <Link to={`/circles/${circleId}/invite`} className="word" data-step="invite.open">
            {copy.invite.open}
          </Link>
        )}
      </div>
      <section className="stack wide">
        <h2>{copy.circle.happened}</h2>
        {timeline.length === 0 && <p>{copy.circle.none}</p>}
        <Thread all={timeline.map((item) => ({ item, circle, me: me.id }))} />
        <Older more={more} show={() => void flow.more()} />
      </section>
      <Link to={`/circles/${circleId}/aloud`} className="word" data-step="aloud.open">
        {copy.aloud.open}
      </Link>
      <NeedHelp />
    </Page>
  )
}

function People({ circle: { members }, me }: { circle: Circle; me: PersonId }) {
  const copy = useWords()
  return (
    <ul className="row-of-people" aria-label={copy.circle.people}>
      {members.map((member) => (
        <li key={member.id}>
          <span className="spot">
            <Puppet figure={figureOf(member)} />
          </span>
          <b>{member.callName ?? member.name}</b>
          <span className="small soft">
            {member.id === me ? copy.circle.you : !member.joined && copy.circle.notJoined}
          </span>
        </li>
      ))}
    </ul>
  )
}
