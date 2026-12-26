import type { CircleAtHome, PersonId } from '@anvaya/shared'
import { circlesInOrder, useHome } from '../../../web/src/flows'
import { useWords } from '../copy'
import { Ball } from '../parts/ball'
import { NotNow, Page } from '../parts/page'
import { Link } from '../router'

type Flow = ReturnType<typeof useHome>[1]

export function CirclesScreen() {
  const copy = useWords()
  const [state, flow] = useHome()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { me, circles, pinning } = state.data
  return (
    <Page title={copy.circles.title} back="/" bar>
      <p className="soft">{circles.length === 0 ? copy.home.noCircles : copy.circles.order}</p>
      <p role="alert">{pinning.is === 'refused' && copy.circles.trouble[pinning.why]}</p>
      <ul className="lines">
        {circlesInOrder(circles).map((circle) => (
          <OneCircle key={circle.id} circle={circle} me={me.id} flow={flow} isBusy={pinning.is === 'working'} />
        ))}
      </ul>
    </Page>
  )
}

interface One {
  circle: CircleAtHome
  me: PersonId
  flow: Flow
  isBusy: boolean
}

function OneCircle({ circle, me, flow, isBusy }: One) {
  const copy = useWords()
  const isPinned = circle.pinned !== null
  const { pin, pinned, pinIt, pinnedIt } = copy.circles
  return (
    <li className="row">
      <Link to={`/circles/${circle.id}`} className="row grow">
        <Ball circle={circle} me={me} hasNews={false} />
        <span className="grow">
          <b>{circle.name}</b>
          <br />
          <span className="small soft">
            {copy.circles.people({ count: circle.members.length })}
            {circle.hasNew && ` · ${copy.circles.new}`}
          </span>
        </span>
      </Link>
      <button
        className="chip"
        aria-label={(isPinned ? pinnedIt : pinIt)({ circle: circle.name })}
        aria-pressed={isPinned}
        aria-disabled={isBusy}
        onClick={() => void flow.pin(circle.id, !isPinned)}
        data-step="circle.pin"
      >
        {isPinned ? pinned : pin}
      </button>
    </li>
  )
}
