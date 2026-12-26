import type { Check } from '@anvaya/shared'
import { HELPLINES } from '@anvaya/shared'
import { en } from '../copy/en'

type Words = Record<Exclude<Check['status'], 'fine'>, string>

/** Help first whenever it is needed, and then why nobody else sees something yet. */
export function CheckNote({ check, words }: { check: Check | null | undefined; words: Words }) {
  if (!check) return null
  const { status, help } = check
  return (
    <>
      {help && <Help />}
      {status !== 'fine' && (
        <p role="status" className="card">
          {words[status]}
        </p>
      )}
    </>
  )
}

/** The numbers come only from `HELPLINES`. While that is empty, there are only the words. */
function Help() {
  return (
    <section role="status" className="card strong" data-step="check.help">
      <p>{en.check.help}</p>
      {HELPLINES.map(({ name, number }) => (
        <a key={number} href={`tel:${number}`} className="big quiet">
          {en.check.call(name, number)}
        </a>
      ))}
    </section>
  )
}
