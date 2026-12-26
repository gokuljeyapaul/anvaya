import { useState, useEffect, useMemo } from 'react'
import type { Call } from '../../api/client'
import { PageFrame } from '../../components/layout/PageFrame'
import { Button } from '../../components/ui/Button'
import { Loading } from '../../components/states/Loading'
import { NothingHere } from '../../components/states/NothingHere'
import { createClient } from '../../api/client'
import { deviceName, createPasskeyCredential } from '../../auth/passkey'
import { en } from '../../copy/en'
import { JoinActions } from './JoinActions'
import type { Invitation } from './JoinActions'

interface JoinScreenProps {
  token: string | null
  navigate: (path: string) => void
}

type JoinMode = 'choose' | 'passkey' | 'password' | 'recovery' | 'declined'

function errorMessage(code: string): string {
  if (code === 'too_many_tries') return en.errors.too_many_tries_invite
  return (en.errors as Record<string, string>)[code] ?? en.errors.internal
}

function RecoveryScreen({ code, navigate }: { code: string; navigate: (p: string) => void }) {
  return (
    <PageFrame>
      <div className="screen">
        <h2 className="screen-heading">{en.auth.recoveryCodeHeading}</h2>
        <p className="screen-subheading">{en.auth.recoveryCodeBody}</p>
        <p className="screen-code">{code}</p>
        <Button
          type="button"
          onClick={() => {
            navigate('/')
          }}
        >
          {en.actions.writtenItDown}
        </Button>
      </div>
    </PageFrame>
  )
}

function JoinWithToken({ joinCall, navigate }: { joinCall: Call; navigate: (p: string) => void }) {
  const [loading, setLoading] = useState(true)
  const [invitation, setInvitation] = useState<Invitation | null>(null)
  const [alreadySignedIn, setAlreadySignedIn] = useState(false)
  const [mode, setMode] = useState<JoinMode>('choose')
  const [password, setPassword] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [recoveryCode, setRecoveryCode] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void (async () => {
      const [invResult, meResult] = await Promise.all([joinCall('seeInvitation', {}), joinCall('seeProfile', {})])
      setLoading(false)
      if (!invResult.ok) return
      setInvitation(invResult.data)
      setAlreadySignedIn(meResult.ok)
    })()
  }, [joinCall])

  async function joinPasskey() {
    setError(null)
    setBusy(true)
    try {
      const opts = await joinCall('startPasskeyJoin', {})
      if (!opts.ok) {
        setError(errorMessage(opts.error))
        return
      }
      const passkey = await createPasskeyCredential(opts.data.options)
      const result = await joinCall('finishPasskeyJoin', { passkeyName: deviceName(), passkey })
      if (!result.ok) {
        setError(errorMessage(result.error))
        return
      }
      setRecoveryCode(result.data.recoveryCode)
      setMode('recovery')
    } catch (err) {
      setError(errorMessage(err instanceof Error ? err.message : 'internal'))
    } finally {
      setBusy(false)
    }
  }

  async function joinPassword() {
    if (!invitation) return
    setError(null)
    setBusy(true)
    const result = await joinCall('join', { password, ...(invitation.needsEmail ? { email } : {}) })
    setBusy(false)
    if (!result.ok) {
      setError(errorMessage(result.error))
      return
    }
    navigate('/')
  }

  async function acceptExisting() {
    setError(null)
    setBusy(true)
    const result = await joinCall('acceptInvitation', {})
    setBusy(false)
    if (!result.ok) {
      setError(errorMessage(result.error))
      return
    }
    navigate('/')
  }

  async function decline() {
    setBusy(true)
    await joinCall('declineInvitation', {})
    setBusy(false)
    setMode('declined')
  }

  if (loading) return <Loading />
  if (!invitation) return <NothingHere />
  if (mode === 'declined') {
    return (
      <PageFrame>
        <div className="screen">
          <p className="screen-info">{en.join.declined}</p>
        </div>
      </PageFrame>
    )
  }
  if (mode === 'recovery') return <RecoveryScreen code={recoveryCode} navigate={navigate} />

  return (
    <PageFrame>
      <div className="screen">
        <h2 className="screen-heading">{invitation.name}</h2>
        <p className="screen-subheading">
          {invitation.invitedBy} {en.join.invitedBy} <strong>{invitation.circleName}</strong>.
        </p>
        <p className="screen-info">
          {en.join.expiresOn}{' '}
          {new Date(invitation.expiresAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}.
        </p>
        {error !== null && (
          <p className="screen-error" role="alert">
            {error}
          </p>
        )}
        <JoinActions
          invitation={invitation}
          alreadySignedIn={alreadySignedIn}
          mode={mode}
          setMode={setMode}
          setError={setError}
          password={password}
          setPassword={setPassword}
          email={email}
          setEmail={setEmail}
          busy={busy}
          onPasskey={() => {
            void joinPasskey()
          }}
          onPassword={() => {
            void joinPassword()
          }}
          onAccept={() => {
            void acceptExisting()
          }}
          onDecline={() => {
            void decline()
          }}
        />
      </div>
    </PageFrame>
  )
}

export function JoinScreen({ token, navigate }: JoinScreenProps) {
  const joinCall = useMemo(() => (token ? createClient({ baseUrl: '/api', invitationToken: token }) : null), [token])

  if (!token || !joinCall) return <NothingHere />
  return <JoinWithToken joinCall={joinCall} navigate={navigate} />
}
