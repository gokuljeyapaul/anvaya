import { DecisionReason } from '@anvaya/shared'
import { useState } from 'react'
import { useLanguage } from '../copy'
import type { AdminCaseProps } from './admin-case'
import { AdminClosing } from './admin-closing'

/** Letting it be seen needs a look. Keeping it closed is always safe. */
export function AdminDecide({ state, flow }: AdminCaseProps) {
  const [{ words: copy }] = useLanguage()
  const [reason, setReason] = useState<DecisionReason>()
  const { one, evidence, isWorking } = state
  const { open, closed, notYours } = copy.admin
  if (!one.mayDecide) return <p>{notYours}</p>
  return (
    <>
      <Reason chosen={reason} choose={setReason} />
      <div className="col">
        <button
          className="big"
          disabled={isWorking}
          onClick={() => void flow.decide('closed', reason)}
          data-step="admin.closed"
        >
          {closed}
        </button>
        {evidence && (
          <button
            className="big quiet"
            disabled={isWorking}
            onClick={() => void flow.decide('open', reason)}
            data-step="admin.open"
          >
            {open}
          </button>
        )}
      </div>
      <AdminClosing
        state={state}
        flow={flow}
        reason={reason}
        done={() => {
          setReason(undefined)
        }}
      />
    </>
  )
}

interface ReasonProps {
  chosen: DecisionReason | undefined
  choose: (reason: DecisionReason | undefined) => void
}

/** Nobody has to. A second tap takes it away again. */
function Reason({ chosen, choose }: ReasonProps) {
  const [{ words: copy }] = useLanguage()
  const words = copy.admin.reasonOf
  return (
    <details className="help">
      <summary data-step="admin.reasons">{words.title}</summary>
      <div className="col">
        <p className="small soft">{words.text}</p>
        <div className="chips" role="group" aria-label={words.title}>
          {DecisionReason.options.map((one) => (
            <button
              key={one}
              className="chip"
              aria-pressed={chosen === one}
              onClick={() => {
                choose(chosen === one ? undefined : one)
              }}
              value={one}
              data-step="admin.reason"
            >
              {words[one]}
            </button>
          ))}
        </div>
      </div>
    </details>
  )
}
