import type { CircleId } from '@anvaya/shared'
import { useState } from 'react'
import { useInvite } from '../../../web/src/flows'
import type { InviteState } from '../../../web/src/flows'
import { useWords } from '../copy'
import { NewcomerForm } from '../parts/newcomer'
import { NotNow, Page } from '../parts/page'
import { ShareLink } from '../parts/share-link'
import { NO_TAG, TagFields, tagFrom } from '../parts/tag'
import { figureOf } from '../puppets/who'
import { Link } from '../../../web-grey/src/router'

type Flow = ReturnType<typeof useInvite>[1]

export function InviteScreen({ circleId }: { circleId: CircleId }) {
  const copy = useWords()
  const [state, flow] = useInvite(circleId)
  if (state.show === 'form') return <Whom state={state} flow={flow} />
  if (state.show !== 'invited') return <NotNow show={state.show} again={() => void flow.open()} />
  const { name, linkUrl } = state
  return (
    <Page title={copy.invite.done.title({ name })}>
      {linkUrl === null ? (
        <p role="status">{copy.invite.emailed}</p>
      ) : (
        <ShareLink url={linkUrl} text={copy.invite.shareText({ name })} by="invite" step="invite.link" />
      )}
      <div className="stack tight">
        <button className="word" onClick={flow.another}>
          {copy.invite.another}
        </button>
        <Link to="/" className="word">
          {copy.sent.done}
        </Link>
      </div>
    </Page>
  )
}

function Whom({ state, flow }: { state: Extract<InviteState, { show: 'form' }>; flow: Flow }) {
  const copy = useWords()
  const { circle, notJoined, sending, trouble } = state
  const [typed, setTyped] = useState(NO_TAG)
  const tag = tagFrom(typed)
  return (
    <Page
      title={copy.invite.title}
      back={`/circles/${circle.id}`}
      family={circle.members.map(figureOf)}
      scene={<p>{copy.invite.into({ circle: circle.name })}</p>}
    >
      {notJoined.length > 0 && (
        <section className="stack">
          <h2>{copy.invite.here}</h2>
          <div className="choices">
            {notJoined.map((one) => (
              <button
                key={one.personId}
                className="choice"
                disabled={sending}
                onClick={() => void flow.inviteToTheirPlace(one)}
              >
                {copy.invite.theirPlace({ name: one.name })}
              </button>
            ))}
          </div>
          <h2>{copy.invite.somebodyNew}</h2>
        </section>
      )}
      <NewcomerForm
        trouble={trouble}
        sending={sending}
        words={copy.invite}
        steps={{ name: 'invite.name', go: 'invite.go' }}
        send={(who) => void flow.invite(who, tag)}
      >
        <TagFields tag={typed} change={setTyped} label={copy.tag.theirs} others={circle.members} />
        {tag && <p className="small soft">{copy.tag.theySay}</p>}
      </NewcomerForm>
    </Page>
  )
}
