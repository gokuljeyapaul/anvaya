import type { Circle, CircleId, Member, PersonId } from '@anvaya/shared'
import { useState } from 'react'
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
      <CheckNote check={circle.check} what={{ kind: 'circle', id: circle.id }} again={() => void flow.open()} />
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

/** Whoever is tapped shows what one can do about their name. */
function People({ circle: { members }, me }: { circle: Circle; me: string }) {
  const copy = useWords()
  const [chosen, setChosen] = useState<PersonId | null>(null)
  const tapped = members.find(({ id }) => id === chosen)
  return (
    <>
      <ul className={`row-of-people ${members.length > 6 ? '' : 'few'}`} aria-label={copy.circle.people}>
        {members.map((one) => (
          <li key={one.id}>
            {one.id === me ? (
              <Somebody one={one} isMe />
            ) : (
              <button
                aria-expanded={chosen === one.id}
                onClick={() => {
                  setChosen(chosen === one.id ? null : one.id)
                }}
                data-step="circle.person"
              >
                <Somebody one={one} isMe={false} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {tapped && (
        <div className="stack tight">
          <b className="sign">{tapped.callName ?? tapped.name}</b>
          {tapped.tag && <WrongTag tag={tapped.tag} />}
          <WrongName kind="person" id={tapped.id} />
        </div>
      )}
    </>
  )
}

function Somebody({ one, isMe }: { one: Member; isMe: boolean }) {
  const copy = useWords()
  return (
    <>
      <span className="spot">
        <Puppet figure={figureOf(one)} />
      </span>
      <b>{one.callName ?? one.name}</b>
      <span className="small soft">{isMe ? copy.circle.you : !one.joined && copy.circle.notJoined}</span>
      {one.tag && <span className="small soft">{tagOf(one.tag, copy)}</span>}
    </>
  )
}
