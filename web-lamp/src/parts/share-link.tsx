import { useState } from 'react'
import { shareLink } from '../../../web/src/flows'
import type { Shared } from '../../../web/src/flows'
import { useLanguage } from '../copy'

/** An address to pass on. It is shown only once. `by` says what it is for. */
export function ShareLink({
  url,
  text,
  by,
  step,
}: {
  url: string
  text: string
  by: 'sent' | 'invite'
  step?: string
}) {
  const [{ words: copy, langs }] = useLanguage()
  const [shared, setShared] = useState<Shared>('closed')
  return (
    <>
      <label className="asked">
        <span>{copy.sent.link}</span>
        <input
          className="field"
          readOnly
          value={url}
          onFocus={({ target }) => {
            target.select()
          }}
          data-step={step}
        />
        <span className="small soft" lang={langs[by].once}>
          {copy[by].once}
        </span>
      </label>
      <div className="stack act">
        <p role="status">{shared !== 'closed' && copy.sent.shared[shared]}</p>
        <button className="press" onClick={() => void shareLink(url, text).then(setShared)}>
          {copy.sent.share}
        </button>
      </div>
    </>
  )
}
