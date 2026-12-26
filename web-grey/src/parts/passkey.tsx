import { useWords } from '../copy'
import { Page } from './page'

/** Below the password, and only where the phone can keep a passkey. */
export function PasskeyInstead({ busy, use, step }: { busy: boolean; use: () => void; step: string }) {
  const copy = useWords()
  return (
    <div className="col middle">
      <span className="small soft">{copy.account.or}</span>
      <button type="button" className="big quiet" disabled={busy} onClick={use} data-step={step}>
        {copy.account.passkey}
      </button>
      <p className="small soft">{copy.account.passkeyHint}</p>
    </div>
  )
}

/** Seen only once, so nothing else is on this page. */
export function RecoveryCode({ code, done }: { code: string; done: () => void }) {
  const copy = useWords()
  return (
    <Page title={copy.recovery.title}>
      <p>{copy.recovery.text}</p>
      <p className="card code" data-step="recovery.code">
        {code}
      </p>
      <button className="big end" onClick={done} data-step="recovery.written-down">
        {copy.recovery.done}
      </button>
    </Page>
  )
}
