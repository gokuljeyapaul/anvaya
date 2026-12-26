import type { Check, SafetyThing } from '@anvaya/shared'
import { useLanguage } from '../copy'
import { AskAPerson } from './ask-a-person'
import { Help } from './help'

type About = 'thing' | 'story' | 'question' | 'me'
interface CheckNoteProps {
  check: Check | null | undefined
  /** Each is told in words of its own. */
  about?: About
  /** When it is about something of a child's. */
  forChild?: boolean
  /** What it is about, so that they can ask a person to look. Then it is loaded `again`. */
  what?: SafetyThing
  again?: () => void
}

/** Of the words, and of their languages. */
const partOf = <T,>(all: { check: T; tell: { check: T }; sent: { check: T }; me: { check: T } }, about: About): T =>
  ({ thing: all.check, story: all.tell.check, question: all.sent.check, me: all.me.check })[about]

/** Help first whenever it is needed, and then why nobody else sees something yet. */
export function CheckNote({ check, about = 'thing', forChild = false, what, again }: CheckNoteProps) {
  const [{ words: copy, langs }] = useLanguage()
  if (!check) return null
  const { status, help } = check
  return (
    <>
      {help && <Help forChild={forChild} />}
      {status !== 'fine' && (
        <p
          role="status"
          className="plainly"
          lang={partOf(langs, about)[status]}
          data-step={status === 'disputed' ? 'dispute.waits' : undefined}
        >
          {partOf(copy, about)[status]}
        </p>
      )}
      {what && <AskAPerson key={what.id} check={check} what={what} again={again} />}
    </>
  )
}
