import type { Stopped, StopTrouble } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { atTime } from '../../../web-grey/src/dates'
import { SignInForm } from './sign-in-form'

interface OpensProps {
  at: string
  /** Named where it is shared with more than one. */
  circle?: string | undefined
  isStopping: boolean
  stop: () => void
}

/** Only for whoever shared it. The time stands still, so that nobody has to hurry. */
export function Opens({ at, circle, isStopping, stop }: OpensProps) {
  const [{ words: copy, langs }] = useLanguage()
  const time = atTime(at)
  return (
    <section className="plainly" lang={langs.calm.opens} data-step="calm.opens">
      <h2>{circle === undefined ? copy.calm.opens({ time }) : copy.calm.opensIn({ time, circle })}</h2>
      <p>{copy.calm.until}</p>
      <button className="press" disabled={isStopping} onClick={stop} data-step="calm.stop">
        {isStopping ? copy.calm.stopping : copy.calm.stop}
      </button>
    </section>
  )
}

/** After stopping it. In one circle, somebody may still see it in another. */
export function StoppedNote({ how, circle }: { how: Stopped; circle?: string | undefined }) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <p role="status" className="plainly" lang={langs.calm.stopped[how]} data-step="calm.stopped">
      {circle === undefined ? copy.calm.stopped[how] : copy.calm.stoppedIn[how]({ circle })}
    </p>
  )
}

/** When stopping it didn't work. */
export function StopTroubleNote({ why, again }: { why: StopTrouble | null; again: () => void }) {
  const [{ words: copy, langs }] = useLanguage()
  if (why === null) return null
  if (why === 'too_late') {
    return (
      <p role="alert" lang={langs.calm.tooLate}>
        {copy.calm.tooLate}
      </p>
    )
  }
  return (
    <>
      <p role="alert">{copy.gathering.trouble[why]}</p>
      {why === 'signed_out' && <SignInForm done={again} />}
    </>
  )
}
