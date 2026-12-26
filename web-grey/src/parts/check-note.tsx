import type { Check } from '@anvaya/shared'
import { en } from '../copy/en'

/** Why nobody else sees something yet, and help whenever it is needed. */
export function CheckNote({ check, words }: { check: Check; words: Record<Exclude<Check['status'], 'fine'>, string> }) {
  const { status, help } = check
  return (
    <>
      {status !== 'fine' && (
        <p role="status" className="card">
          {words[status]}
        </p>
      )}
      {help && <p className="card">{en.sent.check.help}</p>}
    </>
  )
}
