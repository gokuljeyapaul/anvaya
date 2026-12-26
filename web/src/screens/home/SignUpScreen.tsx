import { useState } from 'react'
import type { Language } from '@anvaya/shared'
import { PageFrame } from '../../components/layout/PageFrame'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { Select } from '../../components/ui/Select'
import { call } from '../../api/index'
import { passkeysSupported, deviceName, createPasskeyCredential } from '../../auth/passkey'
import { en } from '../../copy/en'

interface SignUpScreenProps {
  navigate: (path: string) => void
}

type Mode = 'passkey' | 'password' | 'recovery'

const LANGUAGE_OPTIONS = (Object.entries(en.languages) as [Language, string][]).map(([value, label]) => ({
  value,
  label,
}))

const DEFAULT_LANGUAGE: Language = 'en-IN'

function errorMessage(code: string): string {
  return (en.errors as Record<string, string>)[code] ?? en.errors.internal
}

export function SignUpScreen({ navigate }: SignUpScreenProps) {
  const [mode, setMode] = useState<Mode>(passkeysSupported() ? 'passkey' : 'password')
  const [name, setName] = useState('')
  const [language, setLanguage] = useState<string>(DEFAULT_LANGUAGE)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [recoveryCode, setRecoveryCode] = useState('')

  async function signUpPasskey() {
    setError(null)
    setLoading(true)
    try {
      const opts = await call('startPasskeyAccount', { name: name.trim(), language: language as Language })
      if (!opts.ok) {
        setError(errorMessage(opts.error))
        return
      }
      const passkey = await createPasskeyCredential(opts.data.options)
      const result = await call('finishPasskeyAccount', {
        name: name.trim(),
        language: language as Language,
        passkeyName: deviceName(),
        passkey,
      })
      if (!result.ok) {
        setError(errorMessage(result.error))
        return
      }
      setRecoveryCode(result.data.recoveryCode)
      setMode('recovery')
    } catch (err) {
      setError(errorMessage(err instanceof Error ? err.message : 'internal'))
    } finally {
      setLoading(false)
    }
  }

  async function signUpPassword() {
    setError(null)
    setLoading(true)
    const result = await call('signUp', {
      name: name.trim(),
      email,
      password,
      language: language as Language,
    })
    setLoading(false)
    if (!result.ok) {
      setError(errorMessage(result.error))
      return
    }
    navigate('/')
  }

  if (mode === 'recovery') {
    return (
      <PageFrame>
        <div className="screen">
          <h2 className="screen-heading">{en.auth.recoveryCodeHeading}</h2>
          <p className="screen-subheading">{en.auth.recoveryCodeBody}</p>
          <p className="screen-code">{recoveryCode}</p>
          <div className="screen-actions">
            <Button
              type="button"
              onClick={() => {
                navigate('/')
              }}
            >
              {en.actions.writtenItDown}
            </Button>
          </div>
        </div>
      </PageFrame>
    )
  }

  return (
    <PageFrame>
      <div className="screen">
        <h2 className="screen-heading">{en.auth.signUpHeading}</h2>
        {mode === 'passkey' && <p className="screen-subheading">{en.auth.signUpSubheading}</p>}

        {error !== null && (
          <p className="screen-error" role="alert">
            {error}
          </p>
        )}

        {mode === 'passkey' ? (
          <div className="screen-form">
            <Field
              id="name"
              label={en.fields.name}
              value={name}
              onChange={setName}
              placeholder={en.fields.namePlaceholder}
              required
              autoComplete="name"
            />
            <Select
              id="language"
              label={en.fields.language}
              value={language}
              onChange={setLanguage}
              options={LANGUAGE_OPTIONS}
              required
            />
            <div className="screen-actions">
              <Button
                type="button"
                loading={loading}
                onClick={() => {
                  void signUpPasskey()
                }}
              >
                {en.actions.signUpPasskey}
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
          </div>
        ) : (
          <div className="screen-form">
            <Field
              id="name"
              label={en.fields.name}
              value={name}
              onChange={setName}
              placeholder={en.fields.namePlaceholder}
              required
              autoComplete="name"
            />
            <Select
              id="language"
              label={en.fields.language}
              value={language}
              onChange={setLanguage}
              options={LANGUAGE_OPTIONS}
              required
            />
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
              placeholder={en.fields.passwordHint}
              required
              autoComplete="new-password"
            />
            <div className="screen-actions">
              <Button
                type="button"
                loading={loading}
                onClick={() => {
                  void signUpPassword()
                }}
              >
                {en.actions.createAccount}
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
          {en.auth.alreadyHaveAccount}{' '}
          <button
            type="button"
            className="screen-link"
            onClick={() => {
              navigate('/sign-in')
            }}
          >
            {en.actions.signIn}
          </button>
        </p>
      </div>
    </PageFrame>
  )
}
