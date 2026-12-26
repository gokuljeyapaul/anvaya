import { useState } from 'react'
import { shareLink } from '../../../web/src/flows'
import type { Shared } from '../../../web/src/flows'
import { en } from '../copy/en'

/** An address to pass on. It is shown only once. */
export function ShareLink({ url, text, note, step }: { url: string; text: string; note?: string; step?: string }) {
  const [shared, setShared] = useState<Shared>('closed')
  return (
    <>
      <label className="col tight">
        <span className="small soft">{en.sent.link}</span>
        <input
          className="field"
          readOnly
          value={url}
          onFocus={({ target }) => {
            target.select()
          }}
          data-step={step}
        />
        {note && <span className="small soft">{note}</span>}
      </label>
      <div className="col end">
        <p role="status">{en.sent.shared[shared]}</p>
        <button className="big" onClick={() => void shareLink(url, text).then(setShared)}>
          {en.sent.share}
        </button>
      </div>
    </>
  )
}
