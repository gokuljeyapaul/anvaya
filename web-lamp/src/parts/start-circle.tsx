import { useEffect } from 'react'
import { useKept, useStartCircle } from '../../../web/src/flows'
import { useWords } from '../copy'
import { Link } from '../../../web-grey/src/router'
import { Field } from './fields'

/** On a home without a circle. */
export function StartCircle({ done }: { done: () => void }) {
  const copy = useWords()
  const [state, flow] = useStartCircle()
  const [name, setName] = useKept('circle.name', '')
  const hasStarted = state.show === 'started'
  useEffect(() => {
    if (!hasStarted) return
    setName('')
    done()
    // Once, when it is there. What `done` is made of may change with every look at the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasStarted])
  const trouble = state.show === 'form' ? state.trouble : null
  const isBusy = state.show === 'started' || state.sending
  return (
    <form
      className="stack roomy"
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
      <p role="alert">{trouble && copy.start.trouble[trouble]}</p>
      {trouble === 'already_sent' && (
        <Link to="/circles" className="press">
          {copy.start.seeCircles}
        </Link>
      )}
      <button className="press" type="submit" disabled={isBusy} data-step="circle.start">
        {isBusy ? copy.start.going : copy.start.go}
      </button>
    </form>
  )
}
