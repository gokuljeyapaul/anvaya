import { useState } from 'react'
import { PageFrame } from '../../components/layout/PageFrame'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { call } from '../../api/index'
import { en } from '../../copy/en'

interface ResetPasswordScreenProps {
  token: string | null
  navigate: (path: string) => void
}

function errorMessage(code: string): string {
  return (en.errors as Record<string, string>)[code] ?? en.errors.internal
}

export function ResetPasswordScreen({ token, navigate }: ResetPasswordScreenProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)

  async function requestReset() {
    setError(null)
    setLoading(true)
    const result = await call('requestPasswordReset', { email })
    setLoading(false)
    if (!result.ok && result.error !== 'not_found') {
      setError(errorMessage(result.error))
      return
    }
    // Always show the same message whether or not the email is known.
    setDone(true)
  }

  async function finishReset() {
    if (!token) return
    setError(null)
    setLoading(true)
    const result = await call('finishPasswordReset', { token, password })
    setLoading(false)
    if (!result.ok) {
      setError(errorMessage(result.error))
      return
    }
    setDone(true)
  }

  if (token === null) {
    return (
      <PageFrame>
        <div className="screen">
          <h2 className="screen-heading">{en.auth.requestResetHeading}</h2>
          {done ? (
            <p className="screen-info">{en.auth.requestResetDone}</p>
          ) : (
            <>
              <p className="screen-subheading">{en.auth.requestResetBody}</p>
              {error !== null && (
                <p className="screen-error" role="alert">
                  {error}
                </p>
              )}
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
                <Button
                  type="button"
                  loading={loading}
                  onClick={() => {
                    void requestReset()
                  }}
                >
                  {en.actions.sendResetLink}
                </Button>
              </div>
            </>
          )}
          <button
            type="button"
            className="screen-link"
            onClick={() => {
              navigate('/sign-in')
            }}
          >
            {en.actions.back}
          </button>
        </div>
      </PageFrame>
    )
  }

  return (
    <PageFrame>
      <div className="screen">
        <h2 className="screen-heading">{en.auth.finishResetHeading}</h2>
        {done ? (
          <>
            <p className="screen-info">{en.auth.finishResetDone}</p>
            <Button
              type="button"
              onClick={() => {
                navigate('/sign-in')
              }}
            >
              {en.actions.signIn}
            </Button>
          </>
        ) : (
          <>
            {error !== null && (
              <p className="screen-error" role="alert">
                {error}
              </p>
            )}
            <div className="screen-form">
              <Field
                id="password"
                label={en.fields.newPassword}
                type="password"
                value={password}
                onChange={setPassword}
                placeholder={en.fields.passwordHint}
                required
                autoComplete="new-password"
              />
              <Button
                type="button"
                loading={loading}
                onClick={() => {
                  void finishReset()
                }}
              >
                {en.actions.setNewPassword}
              </Button>
            </div>
          </>
        )}
      </div>
    </PageFrame>
  )
}
