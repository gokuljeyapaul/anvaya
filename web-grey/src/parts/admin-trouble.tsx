import { useEffect, useRef } from 'react'
import type { AdminState, AdminTrouble } from '../../../web/src/flows'
import { useLanguage } from '../copy'

type Did = NonNullable<Extract<AdminState, { show: 'cases' | 'case' }>['did']>

/** It comes into sight, because the button may be far down on the page. */
function useInSight(what: unknown) {
  const here = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (what) here.current?.scrollIntoView({ block: 'center' })
  }, [what])
  return here
}

export function AdminTroubleNote({ why }: { why: AdminTrouble | null }) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <p
      ref={useInSight(why)}
      role="alert"
      lang={langs.admin.trouble.failed}
      data-step={why ? 'admin.trouble' : undefined}
    >
      {why && copy.admin.trouble[why]}
    </p>
  )
}

export function AdminDid({ what }: { what: Did | null }) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <p ref={useInSight(what)} role="status" lang={langs.admin.did.open} data-step={what ? 'admin.done' : undefined}>
      {what && <b>{copy.admin.did[what]}</b>}
    </p>
  )
}
