import { callAddress, CONTACTS, digitByDigit, everyHelpline, helpFor, HOME_COUNTRY } from '@anvaya/shared'
import type { LineToCall } from '@anvaya/shared'
import type { ReactNode } from 'react'
import { countryIn } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'

/** For somebody who may need it now. Small, with two numbers in sight. Nothing here is sent or counted. */
export function Help({ forChild }: { forChild: boolean }) {
  const [{ words: copy, langs }] = useLanguage()
  const { first, more } = helpFor(HOME_COUNTRY, forChild)
  return (
    <section className="plainly hard-day" lang={langs.help.text} data-step="check.help">
      <p role="status">{copy.help.text}</p>
      {first.length > 0 && (
        <div className="calls">
          {first.map((line) => (
            <Calls key={line.id} line={line} step="help.call" />
          ))}
        </div>
      )}
      <Fold title={copy.help.more} step="help.more" isOpen={first.length === 0}>
        <Lines lines={more} />
      </Fold>
    </section>
  )
}

/** Always there, for everybody. It opens in place, so that no address says who looked. */
export function NeedHelp() {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <div className="needs-help" lang={langs.help.need} data-step="help.need">
      <Fold title={copy.help.need}>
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
    <details className="fold" open={isOpen}>
      <summary data-step={step}>{title}</summary>
      <div className="stack">{children}</div>
    </details>
  )
}

function Lines({ lines }: { lines: LineToCall[] }) {
  const copy = useWords()
  const { listens, notIn, elsewhere, danger, emergency } = copy.help
  const about: Record<string, string | undefined> = copy.help.about
  return (
    <>
      {lines.length > 0 && <p>{listens}</p>}
      <ul className="stack">
        {lines.map((line) => (
          <li key={line.id} className="stack tight">
            <Calls line={line} />
            <span className="small">
              {line.phones.length === 0 && <b>{line.name ?? emergency}: </b>}
              {about[line.id]}
            </span>
          </li>
        ))}
      </ul>
      <p className="small">
        {lines.length > 0 && <b>{notIn({ country: countryIn(HOME_COUNTRY) })} </b>}
        <a href={CONTACTS.helplineDirectory} target="_blank" rel="noopener noreferrer" className="word">
          {elsewhere}
        </a>{' '}
        {danger}
      </p>
    </>
  )
}

function Calls({ line, step }: { line: LineToCall; step?: string }) {
  const copy = useWords()
  const name = line.name ?? copy.help.emergency
  return line.phones.map((phone, n) => (
    <a
      key={phone}
      href={callAddress(phone)}
      aria-label={copy.help.call({ name, digits: digitByDigit(phone) })}
      className="call"
      data-step={step}
    >
      <span>{n === 0 ? name : copy.help.or}</span>
      <b>{phone}</b>
    </a>
  ))
}
