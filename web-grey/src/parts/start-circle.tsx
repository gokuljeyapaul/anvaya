import { useEffect, useState } from 'react'
import { useStartCircle } from '../../../web/src/flows'
import { en } from '../copy/en'
import { Field } from './fields'

/** On a home without a circle. */
export function StartCircle({ done }: { done: () => void }) {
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
      <h2>{en.start.title}</h2>
      <p className="soft">{en.start.text}</p>
      <Field
        label={en.start.name}
        placeholder={en.start.placeholder}
        autoComplete="off"
        required
        value={name}
        change={setName}
        step="circle.name"
      />
      <p role="alert">{state.show === 'form' && state.trouble && en.start.trouble[state.trouble]}</p>
      <button className="big" type="submit" disabled={isBusy} data-step="circle.start">
        {isBusy ? en.start.going : en.start.go}
      </button>
    </form>
  )
}
