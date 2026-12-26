import { useState } from 'react'
import { PageFrame } from '../../components/layout/PageFrame'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { call } from '../../api/index'
import { passkeysSupported, getPasskeyCredential } from '../../auth/passkey'
import { en } from '../../copy/en'

interface SignInScreenProps {
  then: string
  navigate: (path: string) => void
}

type Mode = 'passkey' | 'password'

function errorMessage(code: string): string {
  return (en.errors as Record<string, string>)[code] ?? en.errors.internal
}

export function SignInScreen({ then, navigate }: SignInScreenProps) {
  const [mode, setMode] = useState<Mode>(passkeysSupported() ? 'passkey' : 'password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function signInPasskey() {
    setError(null)
    setLoading(true)
    try {
      const opts = await call('startPasskeySignIn', {})
      if (!opts.ok) {
        setError(errorMessage(opts.error))
        return
      }
      const passkey = await getPasskeyCredential(opts.data.options)
      const result = await call('finishPasskeySignIn', { passkey })
      if (!result.ok) {
        setError(errorMessage(result.error))
        return
      }
      navigate(then)
    } catch (err) {
      setError(errorMessage(err instanceof Error ? err.message : 'internal'))
    } finally {
      setLoading(false)
    }
  }

  async function signInPassword() {
    setError(null)
    setLoading(true)
    const result = await call('signIn', { email, password })
    setLoading(false)
    if (!result.ok) {
      setError(errorMessage(result.error))
      return
    }
    navigate(then)
  }

  return (
    <PageFrame>
      <div className="screen">
        <h2 className="screen-heading">{en.auth.signInHeading}</h2>

        {error !== null && (
          <p className="screen-error" role="alert">
            {error}
          </p>
        )}

        {mode === 'passkey' ? (
          <div className="screen-actions">
            <Button
              type="button"
              loading={loading}
              onClick={() => {
                void signInPasskey()
              }}
            >
              {en.actions.signInPasskey}
            </Button>
            <button
              type="button"
              className="screen-link"
              onClick={() => {
                setMode('password')
                setError(null)
              }}
            >
              {en.actions.usePasswordInstead}
            </button>
          </div>
        ) : (
          <div className="screen-form">
            <Field
              id="email"
              label={en.fields.email}
              type="email"
              value={email}
              onChange={setEmail}
              placeholder={en.fields.emailPlaceholder}
              required
              autoComplete="email"
            />
            <Field
              id="password"
              label={en.fields.password}
              type="password"
              value={password}
              onChange={setPassword}
              required
              autoComplete="current-password"
            />
            <button
              type="button"
              className="screen-link"
              onClick={() => {
                navigate('/reset-password')
              }}
            >
              {en.actions.forgotPassword}
            </button>
            <div className="screen-actions">
              <Button
                type="button"
                loading={loading}
                onClick={() => {
                  void signInPassword()
                }}
              >
                {en.actions.signIn}
              </Button>
              {passkeysSupported() && (
                <button
                  type="button"
                  className="screen-link"
                  onClick={() => {
                    setMode('passkey')
                    setError(null)
                  }}
                >
                  {en.actions.usePasskeyInstead}
                </button>
              )}
            </div>
          </div>
        )}

        <p className="screen-info">
          {en.auth.noAccount}{' '}
          <button
            type="button"
            className="screen-link"
            onClick={() => {
              navigate('/sign-up')
            }}
          >
            {en.actions.signUp}
          </button>
        </p>
      </div>
    </PageFrame>
  )
}
