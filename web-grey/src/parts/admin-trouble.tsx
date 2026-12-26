import type { AdminTrouble } from '../../../web/src/flows'
import { useLanguage } from '../copy'

export function AdminTroubleNote({ why }: { why: AdminTrouble | null }) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <p role="alert" lang={langs.admin.trouble.failed}>
      {why && copy.admin.trouble[why]}
    </p>
  )
}
