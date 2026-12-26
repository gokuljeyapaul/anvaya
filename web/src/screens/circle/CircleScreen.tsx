import { useState, useEffect } from 'react'
import type { Circle, Member } from '@anvaya/shared'
import { PageFrame } from '../../components/layout/PageFrame'
import { Button } from '../../components/ui/Button'
import { Loading } from '../../components/states/Loading'
import { TryAgain } from '../../components/states/TryAgain'
import { call } from '../../api/index'
import { InviteForm } from './InviteForm'
import { en } from '../../copy/en'

interface CircleScreenProps {
  navigate: (path: string) => void
  reload: () => void
}

function errorMessage(code: string): string {
  return (en.errors as Record<string, string>)[code] ?? en.errors.internal
}

function MemberRow({
  member,
  circleId,
  isCoreMe,
  onRemoved,
}: {
  member: Member
  circleId: string
  isCoreMe: boolean
  onRemoved: () => void
}) {
  const [loading, setLoading] = useState(false)

  async function remove() {
    setLoading(true)
    await call('removeMember', { circleId, personId: member.id })
    setLoading(false)
    onRemoved()
  }

  const roleLabel = member.role === 'core' ? en.circle.admin : member.joined ? en.circle.member : en.circle.notJoined

  return (
    <div className="member-item">
      <span className="member-name">{member.callName ?? member.name}</span>
      <span className="member-role">{roleLabel}</span>
      {isCoreMe && (
        <Button
          variant="secondary"
          loading={loading}
          onClick={() => {
            void remove()
          }}
        >
          {en.actions.remove}
        </Button>
      )}
    </div>
  )
}

export function CircleScreen({ navigate, reload: _reload }: CircleScreenProps) {
  const [circle, setCircle] = useState<Circle | null>(null)
  const [myId, setMyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [inviting, setInviting] = useState(false)

  function fetchData() {
    void (async () => {
      const [circlesRes, meRes] = await Promise.all([call('seeCircles', {}), call('seeProfile', {})])
      if (!circlesRes.ok) {
        if (circlesRes.error === 'sign_in_required') {
          navigate('/sign-in')
          return
        }
        setError(errorMessage(circlesRes.error))
        return
      }
      if (!meRes.ok) {
        setError(errorMessage(meRes.error))
        return
      }
      setMyId(meRes.data.id)
      setCircle(circlesRes.data.items[0] ?? null)
    })()
  }

  // navigate is stable across renders; this effect runs once on mount only
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(fetchData, [])

  if (error !== null) return <TryAgain onRetry={fetchData} />
  if (circle === null && myId === null) return <Loading />

  const me = circle?.members.find((m) => m.id === myId)
  const isCore = me?.role === 'core'

  return (
    <PageFrame>
      <div className="screen">
        <div className="nav-bar">
          <button
            type="button"
            className="screen-link"
            onClick={() => {
              navigate('/')
            }}
          >
            {en.actions.back}
          </button>
        </div>

        <h2 className="screen-heading">{en.pages.circle}</h2>

        {circle === null ? (
          <p className="screen-info">{en.states.empty}</p>
        ) : inviting ? (
          <InviteForm
            circle={circle}
            onDone={() => {
              setInviting(false)
              fetchData()
            }}
          />
        ) : (
          <>
            <div className="member-list">
              {circle.members.map((member) => (
                <MemberRow
                  key={member.id}
                  member={member}
                  circleId={circle.id}
                  isCoreMe={isCore}
                  onRemoved={fetchData}
                />
              ))}
            </div>
            {isCore && (
              <Button
                type="button"
                onClick={() => {
                  setInviting(true)
                }}
              >
                {en.actions.invite}
              </Button>
            )}
          </>
        )}
      </div>
    </PageFrame>
  )
}
