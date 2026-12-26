import type { Check } from '@anvaya/shared'
import { useLanguage } from '../copy'
import { Help } from './help'

type About = 'thing' | 'story' | 'question' | 'me'
interface CheckNoteProps {
  check: Check | null | undefined
  /** Each is told in words of its own. */
  about?: About
  /** When it is about something of a child's. */
  forChild?: boolean
}

/** Of the words, and of their languages. */
const partOf = <T,>(all: { check: T; tell: { check: T }; sent: { check: T }; me: { check: T } }, about: About): T =>
  ({ thing: all.check, story: all.tell.check, question: all.sent.check, me: all.me.check })[about]

/** Help first whenever it is needed, and then why nobody else sees something yet. */
export function CheckNote({ check, about = 'thing', forChild = false }: CheckNoteProps) {
  const [{ words: copy, langs }] = useLanguage()
  if (!check) return null
  const { status, help } = check
  return (
    <>
      {help && <Help forChild={forChild} />}
      {status !== 'fine' && (
        <p role="status" className="card" lang={partOf(langs, about)[status]}>
          {partOf(copy, about)[status]}
        </p>
      )}
    </>
  )
}
