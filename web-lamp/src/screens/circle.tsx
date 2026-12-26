import type { CircleId, Member, PersonId } from '@anvaya/shared'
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
import { ListNotNow, NotNow, Page } from '../parts/page'
import { SomebodysTag } from '../parts/somebodys-tag'
import { WrongName } from '../parts/something-wrong'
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
  if (state.show !== 'ready') {
    const isNot = { show: state.show, again: () => void flow.open() }
    if (!opened) return <NotNow {...isNot} />
    // The same page as below, so what was opened beside the list goes on.
    return (
      <Page title={copy.loading} opened={opened}>
        <ListNotNow {...isNot} />
      </Page>
    )
  }
  const { me, circle, children, timeline, more, tagOff } = state.data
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
      scene={<People circle={circle} me={me.id} tagOff={tagOff} takeOffTag={(id) => void flow.takeOffTag(id)} />}
      family={circle.members.map(figureOf)}
      foot={foot}
      opened={opened}
    >
      <CheckNote check={circle.check} what={{ kind: 'circle', id: circle.id }} again={() => void flow.open()} />
      <Link to={`/post?circle=${circleId}`} className="press other" data-step="post.open">
        <Icon name="plus" />
        {copy.post.open}
      </Link>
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

interface PeopleProps extends Pick<CirclePage, 'circle' | 'tagOff'> {
  me: PersonId
  takeOffTag: (personId: PersonId) => void
}
/** Whoever is tapped shows what one can do about their name. */
function People({ circle: { id: circleId, members }, me, tagOff, takeOffTag }: PeopleProps) {
  const copy = useWords()
  const [chosen, setChosen] = useState<PersonId | null>(null)
  // Only for comfort. The backend decides who may.
  const isCore = members.some(({ id, role }) => id === me && role === 'core')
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
        {isCore && (
          <li>
            <Link to={`/circles/${circleId}/invite`} data-step="invite.open">
              <span className="spot new-one">
                <Icon name="plus" />
              </span>
              <b>{copy.invite.open}</b>
            </Link>
          </li>
        )}
      </ul>
      {tapped && (
        <div className="stack tight">
          <b className="sign">{tapped.callName ?? tapped.name}</b>
          <SomebodysTag key={tapped.id} one={tapped} isCore={isCore} tagOff={tagOff} takeOff={takeOffTag} />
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
