import { useState } from 'react'
import type { Circle, Language } from '@anvaya/shared'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { Select } from '../../components/ui/Select'
import { call } from '../../api/index'
import { en } from '../../copy/en'

const LANGUAGE_OPTIONS = (Object.entries(en.languages) as [Language, string][]).map(([value, label]) => ({
  value,
  label,
}))

function errorMessage(code: string): string {
  return (en.errors as Record<string, string>)[code] ?? en.errors.internal
}

type InviteWho = 'new' | 'already_here'

export function InviteForm({ circle, onDone }: { circle: Circle; onDone: () => void }) {
  const [who, setWho] = useState<InviteWho>('new')
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [callName, setCallName] = useState('')
  const [language, setLanguage] = useState<string>('en-IN')
  const [existingId, setExistingId] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [linkUrl, setLinkUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const unjoined = circle.members.filter((m) => !m.joined)

  async function sendInvite() {
    setError(null)
    setLoading(true)
    const whoInput =
      who === 'already_here'
        ? { kind: 'already_here' as const, personId: existingId }
        : {
            kind: 'new' as const,
            name: name.trim(),
            callName: callName.trim() || name.trim(),
            language: language as Language,
          }
    const result = await call('invite', { circleId: circle.id, email: email.trim() || undefined, who: whoInput })
    setLoading(false)
    if (!result.ok) {
      setError(errorMessage(result.error))
      return
    }
    if (result.data.linkUrl) {
      setLinkUrl(result.data.linkUrl)
    } else {
      onDone()
    }
  }

  async function copyLink() {
    if (!linkUrl) return
    await navigator.clipboard.writeText(linkUrl)
    setCopied(true)
  }

  if (linkUrl) {
    return (
      <div className="screen-form">
        <p className="screen-info">{en.circle.inviteLinkBody}</p>
        <div className="invite-link-box">
          <span style={{ flex: 1 }}>{linkUrl}</span>
          {'share' in navigator ? (
            <Button
              variant="secondary"
              onClick={() => {
                void navigator.share({ url: linkUrl })
              }}
            >
              {en.actions.share}
            </Button>
          ) : (
            <Button
              variant="secondary"
              onClick={() => {
                void copyLink()
              }}
            >
              {copied ? en.states.empty : en.actions.copyLink}
            </Button>
          )}
        </div>
        <Button type="button" onClick={onDone}>
          {en.actions.done}
        </Button>
      </div>
    )
  }

  return (
    <div className="screen-form">
      <h2 className="screen-heading">{en.circle.inviteHeading}</h2>
      {error !== null && (
        <p className="screen-error" role="alert">
          {error}
        </p>
      )}

      {unjoined.length > 0 && (
        <div style={{ display: 'flex', gap: '8px' }}>
          <Button
            variant={who === 'new' ? 'primary' : 'secondary'}
            onClick={() => {
              setWho('new')
            }}
          >
            {en.circle.inviteNewPerson}
          </Button>
          <Button
            variant={who === 'already_here' ? 'primary' : 'secondary'}
            onClick={() => {
              setWho('already_here')
            }}
          >
            {en.circle.inviteAlreadyHere}
          </Button>
        </div>
      )}

      {who === 'already_here' ? (
        <Select
          id="existing"
          label={en.circle.inviteAlreadyHere}
          value={existingId}
          onChange={setExistingId}
          options={unjoined.map((m) => ({ value: m.id, label: m.callName ?? m.name }))}
        />
      ) : (
        <>
          <Field id="inv-name" label={en.fields.inviteName} value={name} onChange={setName} required />
          <Field id="inv-call" label={en.fields.inviteCallName} value={callName} onChange={setCallName} />
          <Select
            id="inv-lang"
            label={en.fields.inviteLanguage}
            value={language}
            onChange={setLanguage}
            options={LANGUAGE_OPTIONS}
          />
        </>
      )}

      <Field
        id="inv-email"
        label={en.fields.inviteEmail}
        type="email"
        value={email}
        onChange={setEmail}
        placeholder={en.fields.emailPlaceholder}
      />

      <div className="screen-actions">
        <Button
          type="button"
          loading={loading}
          disabled={who === 'new' ? !name.trim() : !existingId}
          onClick={() => {
            void sendInvite()
          }}
        >
          {en.actions.sendInvite}
        </Button>
        <button type="button" className="screen-link" onClick={onDone}>
          {en.actions.cancel}
        </button>
      </div>
    </div>
  )
}
