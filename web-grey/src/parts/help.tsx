import { callAddress, digitByDigit, HELP_ABROAD, helplinesFor } from '@anvaya/shared'
import type { Helpline } from '@anvaya/shared'
import { en } from '../copy/en'

/** Where to find help. Nothing here is sent or counted, and it needs no connection. */
export function Help({ forChild }: { forChild: boolean }) {
  const { text, abroad } = en.help
  return (
    <section className="card" data-step="check.help">
      <p role="status">{text}</p>
      <ul className="col">
        {helplinesFor(forChild).map((helpline) => (
          <li key={helpline.id} className="col close">
            <Line helpline={helpline} />
          </li>
        ))}
      </ul>
      <p className="small">
        <b>{abroad.title}</b>{' '}
        <a href={HELP_ABROAD} target="_blank" rel="noopener noreferrer" className="under">
          {abroad.link}
        </a>
        . {abroad.danger}
      </p>
    </section>
  )
}

function Line({ helpline: { id, name, phone, orPhone } }: { helpline: Helpline }) {
  return (
    <>
      <Call name={name} phone={phone} />
      {orPhone && <Call name={name} seen={en.help.or} phone={orPhone} />}
      <span className="small soft">{en.help.about[id]}</span>
    </>
  )
}

function Call({ name, seen = name, phone }: { name: string; seen?: string; phone: string }) {
  return (
    <a href={callAddress(phone)} aria-label={en.help.call(name, digitByDigit(phone))} className="call">
      <span>{seen}</span>
      <b>{phone}</b>
    </a>
  )
}
