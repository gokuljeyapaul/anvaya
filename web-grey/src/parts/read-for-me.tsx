import type { Readable, ReadingState, ReadingTrouble } from '../../../web/src/flows'
import { en } from '../copy/en'
import { SignInForm } from './sign-in-form'

interface ReadForMeProps {
  reading: ReadingState
  way: 'say' | 'page'
  flow: { read: (what: Readable) => Promise<void>; allowAi: () => Promise<void> }
}

/** AI writes it down or types it out, only when they ask for it. */
export function ReadForMe({ reading, way, flow }: ReadForMeProps) {
  switch (reading.is) {
    case 'sending':
    case 'waiting':
      return <p role="status">{en.post.reading}</p>
    case 'ready':
      return (
        <div className="card" role="status">
          <p>{en.post.check[reading.from]}</p>
          {reading.doubtful.length > 0 && (
            <p>
              {en.post.doubtful} <b>{reading.doubtful.join(', ')}</b>
            </p>
          )}
        </div>
      )
    case 'may_we':
      return (
        <div className="card">
          <p>{en.post.mayWe}</p>
          <button className="big quiet" onClick={() => void flow.allowAi()} data-step="post.allow-ai">
            {en.post.yes}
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
  return (
    <div className="col">
      <p role="alert">{why && en.post.notRead[why]}</p>
      {why === 'signed_out' && <SignInForm done={() => void flow.read(way === 'say' ? 'voice' : 'page')} />}
      <button
        className="big quiet"
        onClick={() => void flow.read(way === 'say' ? 'voice' : 'page')}
        data-step="post.read"
      >
        {en.post.read[way]}
      </button>
      <p className="small soft">{en.post.readNote}</p>
    </div>
  )
}
