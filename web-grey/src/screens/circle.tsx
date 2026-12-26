import type { CircleId, Member, PersonId } from '@anvaya/shared'
import { useState } from 'react'
import { useCircle } from '../../../web/src/flows'
import type { CirclePage } from '../../../web/src/flows'
import { useWords } from '../copy'
import { CheckNote } from '../parts/check-note'
import { CirclesChildren } from '../parts/circles-children'
import { Face } from '../parts/face'
import { Older } from '../parts/older'
import { NotNow, Page } from '../parts/page'
import { WrongName } from '../parts/something-wrong'
import { tagOf } from '../parts/tag'
import { SomebodysTag } from '../parts/somebodys-tag'
import { TimelineCard } from '../parts/timeline'
import { Link } from '../router'

export function CircleScreen({ circleId }: { circleId: CircleId }) {
  const copy = useWords()
  const [state, flow] = useCircle(circleId)
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, circle, children, timeline, more, tagOff } = state.data
  return (
    <Page title={circle.name} back="/" bar>
      <CheckNote check={circle.check} what={{ kind: 'circle', id: circle.id }} again={() => void flow.open()} />
      <People circle={circle} me={me.id} tagOff={tagOff} takeOffTag={(id) => void flow.takeOffTag(id)} />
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
    </Page>
  )
}

interface PeopleProps extends Pick<CirclePage, 'circle' | 'tagOff'> {
  me: PersonId
  takeOffTag: (personId: PersonId) => void
}
function People({ circle: { id: circleId, members }, me, tagOff, takeOffTag }: PeopleProps) {
  const copy = useWords()
  const [chosen, setChosen] = useState<PersonId | null>(null)
  const tapped = members.find(({ id }) => id === chosen)
  // Only for comfort. The backend decides who may.
  const isCore = members.some(({ id, role }) => id === me && role === 'core')
  return (
    <section className="col">
      <h2>{copy.circle.people}</h2>
      <ul className="people">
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
        <div className="card outlined">
          <b>{tapped.callName ?? tapped.name}</b>
          <SomebodysTag key={tapped.id} one={tapped} isCore={isCore} tagOff={tagOff} takeOff={takeOffTag} />
          <WrongName kind="person" id={tapped.id} />
        </div>
      )}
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
      {isCore && (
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

function Somebody({ one: { name, callName, joined, tag }, isMe }: { one: Member; isMe: boolean }) {
  const copy = useWords()
  return (
    <>
      <Face name={callName ?? name} size="large" />
      <b>{callName ?? name}</b>
      <span className="soft">{isMe ? copy.circle.you : !joined && copy.circle.notJoined}</span>
      {tag && <span className="soft">{tagOf(tag, copy)}</span>}
    </>
  )
}
