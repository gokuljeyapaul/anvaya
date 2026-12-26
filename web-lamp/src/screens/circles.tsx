import type { CircleAtHome } from '@anvaya/shared'
import { circlesInOrder, useHome } from '../../../web/src/flows'
import { useWords } from '../copy'
import { Puppet } from '../puppets/puppet'
import { figureOf } from '../puppets/who'
import { NeedHelp } from '../parts/help'
import { NotNow, Page } from '../parts/page'
import { Link } from '../../../web-grey/src/router'

type Flow = ReturnType<typeof useHome>[1]

/** Each of them once, although they may be in several circles. */
const everybodyIn = (circles: CircleAtHome[]) => [
  ...new Map(circles.flatMap(({ members }) => members).map((one) => [one.id, figureOf(one)])).values(),
]

export function CirclesScreen() {
  const copy = useWords()
  const [state, flow] = useHome()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { circles, pinning } = state.data
  return (
    <Page
      title={copy.circles.title}
      back="/"
      family={everybodyIn(circles)}
      scene={<p>{circles.length === 0 ? copy.home.noCircles : copy.circles.order}</p>}
    >
      <p role="alert">{pinning.is === 'refused' && copy.circles.trouble[pinning.why]}</p>
      <ul className="lines many">
        {circlesInOrder(circles).map((circle) => (
          <OneCircle key={circle.id} circle={circle} flow={flow} isBusy={pinning.is === 'working'} />
        ))}
      </ul>
      <NeedHelp />
    </Page>
  )
}

interface One {
  circle: CircleAtHome
  flow: Flow
  isBusy: boolean
}

function OneCircle({ circle, flow, isBusy }: One) {
  const copy = useWords()
  const isPinned = circle.pinned !== null
  const { pin, pinned, pinIt, pinnedIt } = copy.circles
  return (
    <li className="row">
      <Link to={`/circles/${circle.id}`} className="row grow">
        <span className="grow">
          <span className="family">
            {circle.members.slice(0, 5).map((member) => (
              <Puppet key={member.id} figure={figureOf(member)} />
            ))}
          </span>
          <b className="sign">{circle.name}</b>
          <br />
          <span className="small soft">
            {copy.circles.people({ count: circle.members.length })}
            {circle.hasNew && ` · ${copy.circles.new}`}
          </span>
        </span>
      </Link>
      <button
        className="choice"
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
