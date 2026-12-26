import type { CircleId } from '@anvaya/shared'
import { useState } from 'react'
import type { AskState, useAsk } from '../../../web/src/flows'
import { useWords } from '../copy'
import { Choice } from './fields'
import { NewcomerForm } from './newcomer'
import { Page } from './page'

interface AddProps {
  state: Extract<AskState, { show: 'question' }>
  flow: ReturnType<typeof useAsk>[1]
  close: () => void
}

/** Somebody whom nobody has asked yet. They only need a name, for the link brings them here. */
export function Add({ state: { addTo, adding, people }, flow, close }: AddProps) {
  const copy = useWords()
  const [circleId, setCircleId] = useState<CircleId | undefined>(addTo[0]?.circleId)
  if (circleId === undefined) return null
  return (
    <Page title={copy.add.title} scene={<p>{copy.add.text}</p>} {...(people.length === 0 && { back: '/' })}>
      <NewcomerForm
        trouble={adding.is === 'refused' ? adding.trouble : null}
        sending={adding.is === 'sending'}
        words={copy.add}
        steps={{ name: 'ask.add-name', go: 'ask.add-go' }}
        send={(who) =>
          void flow.add(circleId, who).then(() => {
            const now = flow.now()
            if (now.show === 'question' && now.adding.is === 'no') close()
          })
        }
      >
        {addTo.length > 1 && (
          <Choice
            label={copy.newcomer.circle}
            value={circleId}
            options={addTo.map(({ circleId: value, circleName: name }) => ({ value, name }))}
            change={setCircleId}
          />
        )}
      </NewcomerForm>
      {people.length > 0 && (
        <button className="word" onClick={close}>
          {copy.add.cancel}
        </button>
      )}
    </Page>
  )
}
