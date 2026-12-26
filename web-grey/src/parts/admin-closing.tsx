import type { AdminClosure, DecisionReason } from '@anvaya/shared'
import { useState } from 'react'
import { closableFor } from '../../../web/src/flows'
import type { Closable } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import type { AdminCaseProps } from './admin-case'

interface ClosingProps extends AdminCaseProps {
  reason: DecisionReason | undefined
  /** The reason was for this one, and not for the next. */
  done: () => void
}
interface Asked {
  of: Closable
  long: 'now' | 'good'
}

/** The account or the circles behind a thing. What that does to the family is said before the tap that does it. */
export function AdminClosing({ state, flow, reason, done }: ClosingProps) {
  const [{ words: copy }] = useLanguage()
  const [asked, setAsked] = useState<Asked | null>(null)
  const { one, isWorking } = state
  const words = copy.admin.closing
  const stop = () => {
    setAsked(null)
  }
  if (asked) {
    const shut = () =>
      void flow.shut(asked.of, asked.long, reason).then(() => {
        stop()
        done()
      })
    return <Sure asked={asked} isWorking={isWorking} yes={shut} no={stop} />
  }
  const isShut = new Set(one.closures.map(({ of }) => of))
  return (
    <section className="col">
      <h2>{words.title}</h2>
      {one.closures.map((closure) => (
        <Shut
          key={closure.of}
          closure={closure}
          isWorking={isWorking}
          again={() => void flow.openAgain(closure.of)}
          good={() => {
            setAsked({ of: closure.of, long: 'good' })
          }}
        />
      ))}
      {closableFor(one)
        .filter((of) => !isShut.has(of))
        .map((of) => (
          <button
            key={of}
            className="big quiet"
            disabled={isWorking}
            onClick={() => {
              setAsked({ of, long: 'now' })
            }}
            data-step={`admin.close-${of}`}
          >
            {words.open[of]}
          </button>
        ))}
    </section>
  )
}

interface ShutProps {
  closure: AdminClosure
  isWorking: boolean
  again: () => void
  good: () => void
}
function Shut({ closure: { of, state }, isWorking, again, good }: ShutProps) {
  const [{ words: copy }] = useLanguage()
  const words = copy.admin.closing
  return (
    <div className="card outlined" data-step={`admin.${of}-closed`}>
      <p>
        <b>{words.open[of]}</b>
        <br />
        {words.state[state]}
      </p>
      {state !== 'for_good' && (
        <>
          <button className="big" disabled={isWorking} onClick={again} data-step="admin.open-again">
            {words.again}
          </button>
          <button className="plain" disabled={isWorking} onClick={good} data-step="admin.for-good">
            {words.good.open}
          </button>
        </>
      )}
    </div>
  )
}

interface SureProps {
  asked: Asked
  isWorking: boolean
  yes: () => void
  no: () => void
}
function Sure({ asked: { of, long }, isWorking, yes, no }: SureProps) {
  const [{ words: copy }] = useLanguage()
  const { ask, means, undo, now, no: leave, open, good } = copy.admin.closing
  const isGood = long === 'good'
  return (
    <section className="card outlined" data-step="admin.sure">
      <h2>{isGood ? good.title : ask[of]}</h2>
      {isGood && <p>{open[of]}</p>}
      <p>{means[of]}</p>
      <p>
        <b>{isGood ? good.text : undo}</b>
      </p>
      <button className="big" disabled={isWorking} onClick={yes} data-step="admin.close-yes">
        {isGood ? good.yes : now}
      </button>
      <button className="plain" onClick={no} data-step="admin.close-no">
        {isGood ? good.no : leave}
      </button>
    </section>
  )
}
