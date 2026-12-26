import { callAddress, CONTACTS, digitByDigit, helplinesFor, HOME_COUNTRY } from '@anvaya/shared'
import type { LineToCall } from '@anvaya/shared'
import { en } from '../copy/en'

/** Where to find help. Nothing here is sent or counted, and it needs no connection. */
export function Help({ forChild }: { forChild: boolean }) {
  const { text, notIn, elsewhere, danger } = en.help
  const lines = helplinesFor(HOME_COUNTRY, forChild)
  return (
    <section className="card" data-step="check.help">
      <p role="status">{text}</p>
      <ul className="col">
        {lines.map((line) => (
          <li key={line.id} className="col close">
            <Line line={line} />
          </li>
        ))}
      </ul>
      <p className="small">
        {lines.length > 0 && <b>{notIn(HOME_COUNTRY)} </b>}
        <a href={CONTACTS.helplineDirectory} target="_blank" rel="noopener noreferrer" className="under">
          {elsewhere}
        </a>{' '}
        {danger}
      </p>
    </section>
  )
}

function Line({ line: { id, name, phones } }: { line: LineToCall }) {
  const called = name ?? en.help.emergency
  return (
    <>
      {phones.map((phone, n) => (
        <a
          key={phone}
          href={callAddress(phone)}
          aria-label={en.help.call(called, digitByDigit(phone))}
          className="call"
        >
          <span>{n === 0 ? called : en.help.or}</span>
          <b>{phone}</b>
        </a>
      ))}
      <span className="small soft">{en.help.about[id]}</span>
    </>
  )
}
