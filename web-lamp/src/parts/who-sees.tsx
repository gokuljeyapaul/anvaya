import type { CircleId, Named, Post } from '@anvaya/shared'
import { nameIn, useAskToShare } from '../../../web/src/flows'
import type { ThingPage, useThing } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { atTime } from '../../../web-grey/src/dates'
import { Opens, StoppedNote } from './calm'
import { Phase } from './lit'

type Flow = ReturnType<typeof useThing>[1]
type Asks = ReturnType<typeof useAskToShare>[1]
type Asking = NonNullable<ReturnType<typeof useAskToShare>[0]>
type Sharing = Extract<Asking, { is: 'share' }>['sharing']
interface Props {
  /** A post or a memory of their own. */
  thing: Pick<Post, 'circles' | 'waits'>
  page: ThingPage
  flow: Flow
}
/** Where it is shared. */
export function WhoSees({ thing: { circles, waits = [] }, page, flow }: Props) {
  const copy = useWords()
  const [asking, asks] = useAskToShare(flow)
  const shared = circles ?? []
  const isWorking = page.doing.is === 'working'
  const nameOf = (id: CircleId) => page.circles.find((circle) => circle.id === id)?.name
  return (
    <div role="group" aria-label={copy.mine.circles} className="stack wide">
      {waits.map(({ circleId, opensAt }) => (
        <Opens
          key={circleId}
          at={opensAt}
          circle={nameOf(circleId)}
          isStopping={isWorking}
          stop={() => {
            asks.no()
            void flow.share(circleId, null)
          }}
        />
      ))}
      {page.doing.is === 'stopped' && <StoppedNote how={page.doing.how} circle={nameOf(page.doing.circleId)} />}
      <h2>{copy.mine.circles}</h2>
      <div className="choices">
        {page.circles.map(({ id, name }) => (
          <button
            key={id}
            className="choice"
            aria-pressed={shared.includes(id)}
            disabled={isWorking || waits.some(({ circleId }) => circleId === id)}
            onClick={() => {
              if (shared.includes(id)) asks.askToTakeOut(id)
              else void asks.look(id)
            }}
            data-step="thing.circle"
          >
            {name}
          </button>
        ))}
      </div>
      {asking ? <Asked asking={asking} asks={asks} page={page} /> : <p>{copy.mine.circlesNote}</p>}
      <Left ids={shared.filter((id) => nameOf(id) === undefined)} isWorking={isWorking} flow={flow} />
    </div>
  )
}

/** Circles that they aren't in any more. */
function Left({ ids, isWorking, flow }: { ids: CircleId[]; isWorking: boolean; flow: Flow }) {
  const copy = useWords()
  if (ids.length === 0) return null
  const takeOut = () => void ids.reduce((before, id) => before.then(() => flow.share(id, null)), Promise.resolve())
  return (
    <button className="press other" disabled={isWorking} onClick={takeOut}>
      {copy.mine.left}
    </button>
  )
}

type AskedOf = Pick<Props, 'page'> & { asking: Asking; asks: Asks }
function Asked({ asking, asks, page }: AskedOf) {
  const circle = page.circles.find(({ id }) => id === asking.id)?.name ?? ''
  if (asking.is === 'take_out') {
    return <TakeOut circle={circle} yes={() => void asks.yes()} no={asks.no} />
  }
  return (
    <Warning
      sharing={asking.sharing}
      members={page.members}
      circle={circle}
      isWorking={page.doing.is === 'working'}
      yes={() => void asks.yes()}
      no={asks.no}
    />
  )
}

interface AskedProps {
  circle: string
  yes: () => void
  no: () => void
}

interface WarningProps extends Pick<ThingPage, 'members'> {
  sharing: Sharing
  isWorking: boolean
}

/** All that it means, before they say yes. */
function Warning({ sharing, members, circle, isWorking, yes, no }: AskedProps & WarningProps) {
  const [{ words: copy, langs }] = useLanguage()
  const { people, hasChild, opensAt } = sharing
  const words = copy.calm.share
  // Whoever joined a moment ago isn't among those of this page yet.
  const isWaited = ({ personId }: Named) => members.some(({ id, joined }) => id === personId && !joined)
  const namesOf = (some: Named[]) => some.map((one) => nameIn(members, one) ?? copy.somebody)
  const [here, notYet] = [people.filter((one) => !isWaited(one)), people.filter(isWaited)]
  return (
    <section className="plainly" lang={langs.calm.share.now} data-step="calm.warning">
      <h2 className="row">
        <Phase is={opensAt === null ? 'full' : 'half'} />
        <span>{words.title({ circle })}</span>
      </h2>
      {people.length === 0 && <p>{words.nobody}</p>}
      {here.length > 0 && <p>{words.people({ names: namesOf(here) })}</p>}
      {notYet.length > 0 && <p>{words.notYet({ names: namesOf(notYet) })}</p>}
      {hasChild && <p>{words.child}</p>}
      <p>{opensAt === null ? words.now : words.later({ time: atTime(opensAt) })}</p>
      <p>{words.remember}</p>
      <button className="press" disabled={isWorking} onClick={yes} data-step="calm.share">
        {words.yes}
      </button>
      <button className="word" onClick={no} data-step="calm.not">
        {words.no}
      </button>
    </section>
  )
}

function TakeOut({ circle, yes, no }: AskedProps) {
  const [{ words: copy, langs }] = useLanguage()
  const words = copy.calm.takeOut
  return (
    <section className="plainly" lang={langs.calm.takeOut.text}>
      <h2>{words.title({ circle })}</h2>
      <p>{words.text}</p>
      <button className="press" onClick={yes} data-step="calm.take-out">
        {words.yes}
      </button>
      <button className="word" onClick={no} data-step="calm.not">
        {words.no}
      </button>
    </section>
  )
}
