import { en } from '../copy/en'
import { Page } from './page'

/** Below the password, and only where the phone can keep a passkey. */
export function PasskeyInstead({ busy, use, step }: { busy: boolean; use: () => void; step: string }) {
  return (
    <div className="col middle">
      <span className="small soft">{en.account.or}</span>
      <button type="button" className="big quiet" disabled={busy} onClick={use} data-step={step}>
        {en.account.passkey}
      </button>
      <p className="small soft">{en.account.passkeyHint}</p>
    </div>
  )
}

/** Seen only once, so nothing else is on this page. */
export function RecoveryCode({ code, done }: { code: string; done: () => void }) {
  return (
    <Page title={en.recovery.title}>
      <p>{en.recovery.text}</p>
      <p className="card code" data-step="recovery.code">
        {code}
      </p>
      <button className="big end" onClick={done} data-step="recovery.written-down">
        {en.recovery.done}
      </button>
    </Page>
  )
}
