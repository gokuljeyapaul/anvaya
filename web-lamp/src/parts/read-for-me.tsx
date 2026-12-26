import type { Readable, ReadingState, ReadingTrouble } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { StillSending } from './sending'
import { SignInForm } from './sign-in-form'

interface ReadForMeProps {
  reading: ReadingState
  way: 'say' | 'page'
  flow: { read: (what: Readable) => Promise<void>; allowAi: () => Promise<void> }
}

/** AI writes it down or types it out, only when they ask for it. */
export function ReadForMe({ reading, way, flow }: ReadForMeProps) {
  const [{ words: copy, langs }] = useLanguage()
  switch (reading.is) {
    case 'sending':
    case 'waiting':
      return (
        <>
          <p role="status">{copy.post.reading}</p>
          <StillSending />
        </>
      )
    case 'ready':
      return (
        <div className="plainly" role="status">
          <p>{copy.post.check[reading.from]}</p>
          {reading.doubtful.length > 0 && (
            <p>
              {copy.post.doubtful} <b>{reading.doubtful.join(', ')}</b>
            </p>
          )}
        </div>
      )
    case 'may_we':
      return (
        <div className="stack">
          <p lang={langs.post.mayWe}>{copy.post.mayWe}</p>
          <button
            className="press other"
            onClick={() => void flow.allowAi()}
            lang={langs.post.yes}
            data-step="post.allow-ai"
          >
            {copy.post.yes}
          </button>
        </div>
      )
    case 'none':
      return <Read way={way} flow={flow} />
    case 'failed':
      return <Read way={way} flow={flow} why={reading.why} />
  }
}

function Read({ way, flow, why }: Omit<ReadForMeProps, 'reading'> & { why?: ReadingTrouble }) {
  const copy = useWords()
  return (
    <div className="stack">
      <p role="alert">{why && copy.post.notRead[why]}</p>
      {why === 'signed_out' && <SignInForm done={() => void flow.read(way === 'say' ? 'voice' : 'page')} />}
      <button
        className="press other"
        onClick={() => void flow.read(way === 'say' ? 'voice' : 'page')}
        data-step="post.read"
      >
        {copy.post.read[way]}
      </button>
      <p className="small soft">{copy.post.readNote}</p>
    </div>
  )
}
