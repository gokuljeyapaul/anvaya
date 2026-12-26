import type { ParentRequest } from '@anvaya/shared'
import { useState } from 'react'
import { useParentRequests } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { goTo } from '../../../web-grey/src/router'

type Flow = ReturnType<typeof useParentRequests>[1]

/** For whoever is asked to look after a child too. */
export function ParentRequests() {
  const [{ words: copy, langs }] = useLanguage()
  const [state, flow] = useParentRequests()
  if (state.show !== 'ready') return null
  const { requests, did, trouble, isWorking } = state.data
  return (
    <>
      {requests.map((request) => (
        <Request key={request.childId} request={request} isWorking={isWorking} flow={flow} />
      ))}
      <p role="alert" lang={trouble ? langs.request.trouble[trouble] : undefined}>
        {trouble && copy.request.trouble[trouble]}
      </p>
      <p role="status" lang={langs.request.refused}>
        {did?.is === 'refused' && copy.request.refused}
      </p>
    </>
  )
}

interface RequestProps {
  request: ParentRequest
  isWorking: boolean
  flow: Flow
}

function Request({ request: { childId, name, askedBy, circles }, isWorking, flow }: RequestProps) {
  const [{ words: copy, langs }] = useLanguage()
  const words = copy.request
  const [isGuardian, setIsGuardian] = useState(false)
  const [on, setOn] = useState<string[]>([])
  // Only what is shown now. A circle may have gone since they switched it on.
  const circleIds = circles.map(({ circleId }) => circleId).filter((id) => on.includes(id))
  const agree = () => {
    void flow.agree(childId, { isGuardian, circleIds }).then((worked) => {
      if (worked) goTo(`/children/${childId}`)
    })
  }
  return (
    <section className="plainly" lang={langs.request.text} data-step="parent.request">
      <h2>{words.title({ who: askedBy.name ?? copy.somebody, name })}</h2>
      <p>{words.text}</p>
      {circles.length > 0 && (
        <>
          <b>{words.circles({ name })}</b>
          {circles.map(({ circleId, name: circle }) => (
            <Tick
              key={circleId}
              says={circle ?? words.closed}
              isOn={on.includes(circleId)}
              turn={(isOn) => {
                setOn(isOn ? [...on, circleId] : on.filter((id) => id !== circleId))
              }}
              step="parent.circle"
            />
          ))}
          <p className="small soft">{words.off({ name })}</p>
          {circles.some(({ isClosed }) => isClosed) && <p className="small soft">{words.waits}</p>}
        </>
      )}
      <Tick says={copy.children.guardian} isOn={isGuardian} turn={setIsGuardian} step="parent.guardian" />
      <button className="press" disabled={isWorking} onClick={agree} data-step="parent.yes">
        {words.yes}
      </button>
      <button className="word" disabled={isWorking} onClick={() => void flow.refuse(childId)} data-step="parent.no">
        {words.no}
      </button>
    </section>
  )
}

interface TickProps {
  says: string
  isOn: boolean
  turn: (isOn: boolean) => void
  step: string
}
const Tick = ({ says, isOn, turn, step }: TickProps) => (
  <label className="tick-box">
    <input
      type="checkbox"
      checked={isOn}
      onChange={({ target }) => {
        turn(target.checked)
      }}
      data-step={step}
    />
    <span className="grow">{says}</span>
  </label>
)
