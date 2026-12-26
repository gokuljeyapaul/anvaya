import type { ReactNode } from 'react'
import type { AskState, useAsk } from '../../../web/src/flows'
import { useWords } from '../copy'
import { Puppet } from '../puppets/puppet'
import { figureOf } from '../puppets/who'
import { Icon } from './icons'

interface WhoProps {
  state: Extract<AskState, { show: 'question' }>
  flow: ReturnType<typeof useAsk>[1]
  add: () => void
}

/** With more than these, whoever is chosen stands alone. */
const FEW = 6

/** Everybody one can ask stands in a line. The light goes to whom they choose. */
export function Who({ state: { people, who, addTo }, flow, add }: WhoProps) {
  const copy = useWords()
  const isShort = who !== null && people.length > FEW
  const areInOneCircle = new Set(people.map(({ circleId }) => circleId)).size === 1
  return (
    <div role="group" aria-label={copy.ask.who} className="stack">
      <p>{copy.ask.who}</p>
      <div className={`who ${people.length > FEW ? '' : 'few'}`}>
        {(isShort ? [who] : people).map((one) => (
          <Somebody
            key={one.circleId + one.personId}
            isChosen={one === who}
            name={one.name}
            under={areInOneCircle ? null : one.circleName}
            choose={() => {
              flow.choose(one)
            }}
          >
            <Puppet figure={figureOf({ id: one.personId, callName: one.name })} />
          </Somebody>
        ))}
        {isShort && (
          <button
            onClick={() => {
              flow.choose(null)
            }}
          >
            <span className="name">{copy.ask.somebodyElse}</span>
          </button>
        )}
        {!isShort && addTo.length > 0 && (
          <button onClick={add} data-step="ask.add">
            <span className="spot new-one">
              <Icon name="plus" />
            </span>
            <span className="name">{copy.add.open}</span>
          </button>
        )}
      </div>
    </div>
  )
}

interface SomebodyProps {
  isChosen: boolean
  name: string
  under: string | null
  choose: () => void
  children: ReactNode
}
function Somebody({ isChosen, name, under, choose, children }: SomebodyProps) {
  return (
    <button aria-pressed={isChosen} onClick={choose} data-step="ask.who">
      <span className="spot">{children}</span>
      <span className="name">{name}</span>
      {under && <span className="small soft">{under}</span>}
    </button>
  )
}
