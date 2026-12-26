import { useState } from 'react'
import type { Language, NewsItem } from '@anvaya/shared'
import type { Page } from '../../navigation/open-page'
import { PageFrame } from '../../components/layout/PageFrame'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/Field'
import { Select } from '../../components/ui/Select'
import { call } from '../../api/index'
import { en } from '../../copy/en'

type HomeScreenProps = Extract<Page, { show: 'home' }> & {
  navigate: (path: string) => void
  reload: () => void
}

const LANGUAGE_OPTIONS = (Object.entries(en.languages) as [Language, string][]).map(([value, label]) => ({
  value,
  label,
}))

function errorMessage(code: string): string {
  return (en.errors as Record<string, string>)[code] ?? en.errors.internal
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function newsLabel(item: NewsItem): string {
  const from = item.from ?? '—'
  const what = item.kind === 'question' ? en.home.question : item.kind === 'story' ? en.home.story : en.home.reply
  return `${from} ${what}`
}

function StartCircle({ reload }: { reload: () => void }) {
  const [circleName, setCircleName] = useState('')
  const [addPerson, setAddPerson] = useState(false)
  const [personName, setPersonName] = useState('')
  const [personCallName, setPersonCallName] = useState('')
  const [personLanguage, setPersonLanguage] = useState<string>('en-IN')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function start() {
    setError(null)
    setLoading(true)
    const teller =
      addPerson && personName.trim()
        ? {
            name: personName.trim(),
            callName: personCallName.trim() || personName.trim(),
            language: personLanguage as Language,
          }
        : undefined
    const result = await call('startCircle', { name: circleName.trim(), teller })
    setLoading(false)
    if (!result.ok) {
      setError(errorMessage(result.error))
      return
    }
    reload()
  }

  return (
    <div className="screen-form">
      <h2 className="screen-heading">{en.home.noCircle}</h2>
      <p className="screen-subheading">{en.home.noCircleBody}</p>
      {error !== null && (
        <p className="screen-error" role="alert">
          {error}
        </p>
      )}
      <Field
        id="circle-name"
        label={en.fields.circleName}
        value={circleName}
        onChange={setCircleName}
        placeholder={en.fields.circleNamePlaceholder}
        required
      />
      {!addPerson ? (
        <button
          type="button"
          className="screen-link"
          onClick={() => {
            setAddPerson(true)
          }}
        >
          + {en.home.addFirstPerson}
        </button>
      ) : (
        <>
          <Field
            id="person-name"
            label={en.fields.firstPersonName}
            value={personName}
            onChange={setPersonName}
            required
          />
          <Field
            id="person-call-name"
            label={en.fields.firstPersonCallName}
            value={personCallName}
            onChange={setPersonCallName}
          />
          <Select
            id="person-language"
            label={en.fields.firstPersonLanguage}
            value={personLanguage}
            onChange={setPersonLanguage}
            options={LANGUAGE_OPTIONS}
          />
        </>
      )}
      <Button
        type="button"
        loading={loading}
        disabled={!circleName.trim()}
        onClick={() => {
          void start()
        }}
      >
        {en.actions.startCircle}
      </Button>
    </div>
  )
}

export function HomeScreen({ home, navigate, reload }: Omit<HomeScreenProps, 'show'>) {
  const [signingOut, setSigningOut] = useState(false)

  async function signOut() {
    setSigningOut(true)
    await call('signOut', {})
    navigate('/sign-in')
  }

  return (
    <PageFrame>
      <div className="screen">
        <div className="nav-bar">
          <strong style={{ flex: 1 }}>{home.me.name}</strong>
          <button
            type="button"
            className="screen-link"
            onClick={() => {
              navigate('/circle')
            }}
          >
            {en.actions.viewFamily}
          </button>
          <Button
            variant="secondary"
            loading={signingOut}
            onClick={() => {
              void signOut()
            }}
          >
            {en.actions.signOut}
          </Button>
        </div>

        {home.circles.length === 0 ? (
          <StartCircle reload={reload} />
        ) : (
          <>
            <Button
              type="button"
              onClick={() => {
                navigate('/ask')
              }}
            >
              {en.actions.askQuestion}
            </Button>

            <h2 className="screen-heading">{en.home.whatsNew}</h2>
            {home.news.length === 0 ? (
              <p className="screen-info">{en.home.noNews}</p>
            ) : (
              <div className="news-list">
                {home.news.map((item) => (
                  <a
                    key={item.turnId}
                    className="news-item"
                    href={`/threads/${item.threadId}`}
                    onClick={(e) => {
                      e.preventDefault()
                      navigate(`/threads/${item.threadId}`)
                    }}
                  >
                    <span className="news-item-from">{newsLabel(item)}</span>
                    <span className="news-item-what">{item.circleName}</span>
                    <span className="news-item-time">{formatDate(item.createdAt)}</span>
                  </a>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </PageFrame>
  )
}
