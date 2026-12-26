import { useEffect, useState } from 'react'
import { useStartCircle } from '../../../web/src/flows'
import { useWords } from '../copy'
import { Field } from './fields'

/** On a home without a circle. */
export function StartCircle({ done }: { done: () => void }) {
  const copy = useWords()
  const [state, flow] = useStartCircle()
  const [name, setName] = useState('')
  const hasStarted = state.show === 'started'
  useEffect(() => {
    if (hasStarted) done()
    // Once, when it is there. What `done` is made of may change with every look at the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasStarted])
  const isBusy = state.show === 'started' || state.sending
  return (
    <form
      className="col roomy"
      onSubmit={(event) => {
        event.preventDefault()
        void flow.start(name)
      }}
    >
      <h2>{copy.start.title}</h2>
      <p className="soft">{copy.start.text}</p>
      <Field
        label={copy.start.name}
        placeholder={copy.start.placeholder}
        autoComplete="off"
        required
        value={name}
        change={setName}
        step="circle.name"
      />
      <p role="alert">{state.show === 'form' && state.trouble && copy.start.trouble[state.trouble]}</p>
      <button className="big" type="submit" disabled={isBusy} data-step="circle.start">
        {isBusy ? copy.start.going : copy.start.go}
      </button>
    </form>
  )
}
