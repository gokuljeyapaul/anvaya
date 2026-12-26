import type { Check } from '@anvaya/shared'
import { Help } from './help'

interface CheckNoteProps {
  check: Check | null | undefined
  words: Record<Exclude<Check['status'], 'fine'>, string>
  /** When it is about something of a child's. */
  forChild?: boolean
}

/** Help first whenever it is needed, and then why nobody else sees something yet. */
export function CheckNote({ check, words, forChild = false }: CheckNoteProps) {
  if (!check) return null
  const { status, help } = check
  return (
    <>
      {help && <Help forChild={forChild} />}
      {status !== 'fine' && (
        <p role="status" className="card">
          {words[status]}
        </p>
      )}
    </>
  )
}
