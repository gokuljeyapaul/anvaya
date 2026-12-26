import type { CircleId, Named, Post } from '@anvaya/shared'
import { useState } from 'react'
import { nameIn } from '../../../web/src/flows'
import type { ThingPage, useThing } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { atTime } from '../dates'
import { Opens, StoppedNote } from './calm'

type Flow = ReturnType<typeof useThing>[1]
type Sharing = NonNullable<Awaited<ReturnType<Flow['lookAtSharing']>>>
interface Props {
  /** A post or a memory of their own. */
  thing: Pick<Post, 'circles' | 'waits'>
  page: ThingPage
  flow: Flow
}
type Asking = { is: 'share'; id: CircleId; sharing: Sharing } | { is: 'take_out'; id: CircleId }

/** Nothing goes to a circle before they know who would see it there, and nothing leaves one without a question. */
function useAsking(flow: Flow) {
  const [asking, setAsking] = useState<Asking | null>(null)
  const look = async (id: CircleId) => {
    const sharing = await flow.lookAtSharing(id)
    setAsking(sharing && { is: 'share', id, sharing })
  }
  const close = () => {
    setAsking(null)
  }
  return {
    asking,
    look,
    close,
    askToTakeOut(id: CircleId) {
      setAsking({ is: 'take_out', id })
    },
    async share(id: CircleId, mark: string) {
      await flow.share(id, mark)
      const now = flow.now()
      const isOther = now.show === 'ready' && now.data.doing.is === 'refused' && now.data.doing.why === 'look_again'
      if (isOther) await look(id)
      else close()
    },
    takeOut(id: CircleId) {
      close()
      void flow.share(id, null)
    },
  }
}

/** Where it is shared. */
export function WhoSees({ thing: { circles, waits = [] }, page, flow }: Props) {
  const copy = useWords()
  const does = useAsking(flow)
  const shared = circles ?? []
  const isWorking = page.doing.is === 'working'
  const nameOf = (id: CircleId) => page.circles.find((circle) => circle.id === id)?.name
  return (
    <div role="group" aria-label={copy.mine.circles} className="col">
      {waits.map(({ circleId, opensAt }) => (
        <Opens
          key={circleId}
          at={opensAt}
          circle={nameOf(circleId)}
          isStopping={isWorking}
          stop={() => {
            does.takeOut(circleId)
          }}
        />
      ))}
      {page.doing.is === 'stopped' && <StoppedNote how={page.doing.how} circle={nameOf(page.doing.circleId)} />}
      <h2>{copy.mine.circles}</h2>
      <div className="chips">
        {page.circles.map(({ id, name }) => (
          <button
            key={id}
            className="chip"
            aria-pressed={shared.includes(id)}
            disabled={isWorking || waits.some(({ circleId }) => circleId === id)}
            onClick={() => {
              if (shared.includes(id)) does.askToTakeOut(id)
              else void does.look(id)
            }}
            data-step="thing.circle"
          >
            {name}
          </button>
        ))}
      </div>
      {does.asking ? (
        <Asked asking={does.asking} does={does} page={page} />
      ) : (
        <p className="small soft">{copy.mine.circlesNote}</p>
      )}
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
    <button className="big quiet" disabled={isWorking} onClick={takeOut}>
      {copy.mine.left}
    </button>
  )
}

type AskedOf = Pick<Props, 'page'> & { asking: Asking; does: ReturnType<typeof useAsking> }
function Asked({ asking, does, page }: AskedOf) {
  const circle = page.circles.find(({ id }) => id === asking.id)?.name ?? ''
  if (asking.is === 'take_out') {
    const yes = () => {
      does.takeOut(asking.id)
    }
    return <TakeOut circle={circle} yes={yes} no={does.close} />
  }
  const { id, sharing } = asking
  return (
    <Warning
      sharing={sharing}
      members={page.members}
      circle={circle}
      isWorking={page.doing.is === 'working'}
      yes={() => void does.share(id, sharing.mark)}
      no={does.close}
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
    <section className="card" lang={langs.calm.share.now} data-step="calm.warning">
      <h2>{words.title({ circle })}</h2>
      {people.length === 0 && <p>{words.nobody}</p>}
      {here.length > 0 && <p>{words.people({ names: namesOf(here) })}</p>}
      {notYet.length > 0 && <p>{words.notYet({ names: namesOf(notYet) })}</p>}
      {hasChild && <p>{words.child}</p>}
      <p>{opensAt === null ? words.now : words.later({ time: atTime(opensAt) })}</p>
      <p className="soft">{words.remember}</p>
      <button className="big" disabled={isWorking} onClick={yes} data-step="calm.share">
        {words.yes}
      </button>
      <button className="plain" onClick={no} data-step="calm.not">
        {words.no}
      </button>
    </section>
  )
}

function TakeOut({ circle, yes, no }: AskedProps) {
  const [{ words: copy, langs }] = useLanguage()
  const words = copy.calm.takeOut
  return (
    <section className="card" lang={langs.calm.takeOut.text}>
      <h2>{words.title({ circle })}</h2>
      <p>{words.text}</p>
      <button className="big" onClick={yes} data-step="calm.take-out">
        {words.yes}
      </button>
      <button className="plain" onClick={no} data-step="calm.not">
        {words.no}
      </button>
    </section>
  )
}
