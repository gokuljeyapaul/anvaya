import type { Check, SafetyThing } from '@anvaya/shared'
import { useState } from 'react'
import { mayAskSomebody, useDispute } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { SafetyTroubleNote } from './safety-trouble'

interface AskAPersonProps {
  check: Check
  what: SafetyThing
  again?: (() => void) | undefined
}

/**
 * Under something that is held: what it was about, what a person said, and asking one to look. Nobody can change what was
 * told or asked. For all the rest the same is said whatever the reason, and never that changing it opens it.
 */
export function AskAPerson({ check, what, again }: AskAPersonProps) {
  const [{ words: copy, langs }] = useLanguage()
  const { about, answered, status } = check
  if (status !== 'held') return null
  const words: Partial<Record<string, string>> = copy.dispute.about
  return (
    <>
      {about && words[about] && (
        <p className="soft" lang={langs.dispute.about.violence}>
          {words[about]}
        </p>
      )}
      {answered && (
        <p role="status" lang={langs.dispute.answered[answered]} data-step="dispute.answered">
          <b>{copy.dispute.answered[answered]}</b>
        </p>
      )}
      {what.kind !== 'turn' && (
        <p lang={langs.dispute.changing} data-step="dispute.changing">
          {copy.dispute.changing}
        </p>
      )}
      {mayAskSomebody(check) && <Asking what={what} again={again} />}
    </>
  )
}

function Asking({ what, again }: Omit<AskAPersonProps, 'check'>) {
  const [{ words: copy, langs }] = useLanguage()
  const [{ doing, trouble }, flow] = useDispute(what)
  const [isAsking, setIsAsking] = useState(false)
  const words = copy.dispute
  if (!isAsking) {
    return (
      <button
        className="big quiet"
        onClick={() => {
          setIsAsking(true)
        }}
        lang={langs.dispute.open}
        data-step="dispute.open"
      >
        {words.open}
      </button>
    )
  }
  return (
    <div className="card outlined" role="group" aria-labelledby={`look-${what.id}`} lang={langs.dispute.text}>
      <h2 id={`look-${what.id}`}>{words.title}</h2>
      <p>{words.text}</p>
      <SafetyTroubleNote why={trouble} again={again} />
      <button
        className="big"
        disabled={doing !== 'nothing'}
        onClick={() => {
          void flow.ask().then(() => {
            if (flow.now().doing === 'asked') again?.()
          })
        }}
        data-step="dispute.yes"
      >
        {doing === 'working' ? words.asking : words.yes}
      </button>
      <button
        className="plain"
        onClick={() => {
          setIsAsking(false)
        }}
        data-step="dispute.no"
      >
        {words.no}
      </button>
    </div>
  )
}
