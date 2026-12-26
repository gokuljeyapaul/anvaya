import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { passkeysSupported } from '../../auth/passkey'
import { en } from '../../copy/en'

export interface Invitation {
  invitedBy: string
  circleName: string
  name: string
  expiresAt: string
  needsEmail: boolean
}

type JoinMode = 'choose' | 'passkey' | 'password' | 'recovery' | 'declined'

export function JoinActions({
  invitation,
  alreadySignedIn,
  mode,
  setMode,
  setError,
  password,
  setPassword,
  email,
  setEmail,
  busy,
  onPasskey,
  onPassword,
  onAccept,
  onDecline,
}: {
  invitation: Invitation
  alreadySignedIn: boolean
  mode: JoinMode
  setMode: (m: JoinMode) => void
  setError: (e: string | null) => void
  password: string
  setPassword: (v: string) => void
  email: string
  setEmail: (v: string) => void
  busy: boolean
  onPasskey: () => void
  onPassword: () => void
  onAccept: () => void
  onDecline: () => void
}) {
  if (mode === 'choose') {
    return (
      <div className="screen-actions">
        {alreadySignedIn ? (
          <Button type="button" loading={busy} onClick={onAccept}>
            {en.actions.acceptInvitation}
          </Button>
        ) : (
          <>
            {passkeysSupported() && (
              <Button
                type="button"
                onClick={() => {
                  setMode('passkey')
                  setError(null)
                }}
              >
                {en.actions.joinPasskey}
              </Button>
            )}
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                setMode('password')
                setError(null)
              }}
            >
              {en.actions.joinPassword}
            </Button>
          </>
        )}
        <button type="button" className="screen-link" onClick={onDecline}>
          {en.actions.decline}
        </button>
      </div>
    )
  }

  if (mode === 'passkey') {
    return (
      <div className="screen-actions">
        <Button type="button" loading={busy} onClick={onPasskey}>
          {en.actions.joinPasskey}
        </Button>
        <button
          type="button"
          className="screen-link"
          onClick={() => {
            setMode('choose')
            setError(null)
          }}
        >
          {en.actions.back}
        </button>
      </div>
    )
  }

  return (
    <div className="screen-form">
      {invitation.needsEmail && (
        <Field
          id="join-email"
          label={en.fields.email}
          type="email"
          value={email}
          onChange={setEmail}
          placeholder={en.fields.emailPlaceholder}
          required
          autoComplete="email"
        />
      )}
      <Field
        id="join-password"
        label={en.fields.password}
        type="password"
        value={password}
        onChange={setPassword}
        placeholder={en.fields.passwordHint}
        required
        autoComplete="new-password"
      />
      <div className="screen-actions">
        <Button type="button" loading={busy} onClick={onPassword}>
          {en.actions.joinPassword}
        </Button>
        <button
          type="button"
          className="screen-link"
          onClick={() => {
            setMode('choose')
            setError(null)
          }}
        >
          {en.actions.back}
        </button>
      </div>
    </div>
  )
}
