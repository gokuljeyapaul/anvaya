import { callAddress, CONTACTS, digitByDigit, everyHelpline, helpFor, HOME_COUNTRY } from '@anvaya/shared'
import type { LineToCall } from '@anvaya/shared'
import type { ReactNode } from 'react'
import { en } from '../copy/en'

/** For somebody who may need it now. Small, with two numbers in sight. Nothing here is sent or counted. */
export function Help({ forChild }: { forChild: boolean }) {
  const { first, more } = helpFor(HOME_COUNTRY, forChild)
  return (
    <section className="card help" data-step="check.help">
      <p role="status">{en.help.text}</p>
      {first.length > 0 && (
        <div className="calls">
          {first.map((line) => (
            <Calls key={line.id} line={line} step="help.call" />
          ))}
        </div>
      )}
      <Fold title={en.help.more} step="help.more" isOpen={first.length === 0}>
        <Lines lines={more} />
      </Fold>
    </section>
  )
}

/** Always there, for everybody. It opens in place, so that no address says who looked. */
export function NeedHelp() {
  return (
    <div className="help soft" data-step="help.need">
      <Fold title={en.help.need}>
        <Lines lines={everyHelpline(HOME_COUNTRY)} />
      </Fold>
    </div>
  )
}

interface FoldProps {
  title: string
  step?: string
  isOpen?: boolean
  children: ReactNode
}

function Fold({ title, step, isOpen = false, children }: FoldProps) {
  return (
    <details open={isOpen}>
      <summary data-step={step}>{title}</summary>
      <div className="col">{children}</div>
    </details>
  )
}

function Lines({ lines }: { lines: LineToCall[] }) {
  const { listens, notIn, elsewhere, danger, about } = en.help
  return (
    <>
      {lines.length > 0 && <p>{listens}</p>}
      <ul className="col">
        {lines.map((line) => (
          <li key={line.id} className="col close">
            <Calls line={line} />
            <span className="small">
              {line.phones.length === 0 && <b>{nameOf(line)}: </b>}
              {about[line.id]}
            </span>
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
    </>
  )
}

const nameOf = ({ name }: LineToCall) => name ?? en.help.emergency

function Calls({ line, step }: { line: LineToCall; step?: string }) {
  return line.phones.map((phone, n) => (
    <a
      key={phone}
      href={callAddress(phone)}
      aria-label={en.help.call(nameOf(line), digitByDigit(phone))}
      className="call"
      data-step={step}
    >
      <span>{n === 0 ? nameOf(line) : en.help.or}</span>
      <b>{phone}</b>
    </a>
  ))
}
