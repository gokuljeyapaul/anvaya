import type { Circle, CircleId } from '@anvaya/shared'
import type { ReactNode } from 'react'
import { useCircle } from '../../../web/src/flows'
import type { CirclePage } from '../../../web/src/flows'
import { Link } from '../../../web-grey/src/router'
import { useWords } from '../copy'
import { CheckNote } from '../parts/check-note'
import { CirclesChildren } from '../parts/circles-children'
import { NeedHelp } from '../parts/help'
import { Icon } from '../parts/icons'
import { Older } from '../parts/older'
import { NotNow, Page } from '../parts/page'
import { WrongName, WrongTag } from '../parts/something-wrong'
import { tagOf } from '../parts/tag'
import { Thread } from '../parts/thread'
import { Puppet } from '../puppets/puppet'
import { figureOf } from '../puppets/who'

interface CircleProps {
  circleId: CircleId
  /** One thing of its timeline. */
  opened: { from: string; it: ReactNode } | null
}

export function CircleScreen({ circleId, opened }: CircleProps) {
  const copy = useWords()
  const [state, flow] = useCircle(circleId)
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, circle, children, timeline, more } = state.data
  const foot = circle.members.length > 1 && (
    <Link to={`/ask?circle=${circleId}`} className="foot">
      <Icon name="lamp" />
      {copy.circle.ask}
    </Link>
  )
  return (
    <Page
      title={circle.name}
      back="/"
      scene={<People circle={circle} me={me.id} />}
      family={circle.members.map(figureOf)}
      foot={foot}
      opened={opened}
    >
      <CheckNote check={circle.check} />
      <ToDo page={state.data} />
      <section className="stack">
        <h2>{copy.circle.happened}</h2>
        {timeline.length === 0 && <p>{copy.circle.none}</p>}
        <Thread all={timeline.map((item) => ({ item, circle, me: me.id }))} />
        <Older more={more} show={() => void flow.more()} />
      </section>
      <CirclesChildren circle={circle} items={children} me={me.id} />
      <div className="also">
        <Link to={`/circles/${circleId}/aloud`} className="word" data-step="aloud.open">
          {copy.aloud.open}
        </Link>
        <Link to={`/circles/${circleId}/who`} className="word" data-step="tag.open">
          {copy.tag.open}
        </Link>
        <WrongName kind="circle" id={circle.id} />
        <WrongTag circle={circle} me={me.id} />
      </div>
      <NeedHelp />
    </Page>
  )
}

function ToDo({ page: { me, circle } }: { page: CirclePage }) {
  const copy = useWords()
  // Only for comfort. The backend decides who may.
  const mayInvite = circle.members.some(({ id, role }) => id === me.id && role === 'core')
  return (
    <div className="choices">
      <Link to={`/post?circle=${circle.id}`} className="press other" data-step="post.open">
        <Icon name="plus" />
        {copy.post.open}
      </Link>
      {mayInvite && (
        <Link to={`/circles/${circle.id}/invite`} className="word" data-step="invite.open">
          {copy.invite.open}
        </Link>
      )}
    </div>
  )
}

function People({ circle: { members }, me }: { circle: Circle; me: string }) {
  const copy = useWords()
  return (
    <ul className={`row-of-people ${members.length > 6 ? '' : 'few'}`} aria-label={copy.circle.people}>
      {members.map((member) => (
        <li key={member.id}>
          <span className="spot">
            <Puppet figure={figureOf(member)} />
          </span>
          <b>{member.callName ?? member.name}</b>
          <span className="small soft">
            {member.id === me ? copy.circle.you : !member.joined && copy.circle.notJoined}
          </span>
          {member.tag && <span className="small soft">{tagOf(member.tag, copy)}</span>}
        </li>
      ))}
    </ul>
  )
}
