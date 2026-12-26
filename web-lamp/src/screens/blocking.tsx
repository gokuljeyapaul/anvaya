import type { Member } from '@anvaya/shared'
import { useState } from 'react'
import { nameIn, useBlocking } from '../../../web/src/flows'
import type { BlockingPage } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { NotNow, Page } from '../parts/page'
import { SafetyTroubleNote } from '../parts/safety-trouble'
import { WrongName } from '../parts/something-wrong'

type Flow = ReturnType<typeof useBlocking>[1]
interface Props {
  page: BlockingPage
  flow: Flow
}

/** Whom they blocked, and blocking somebody. */
export function BlockingScreen() {
  const [{ words: copy, langs }] = useLanguage()
  const [state, flow] = useBlocking()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { blocked, did, trouble } = state.data
  const words = copy.blocking
  return (
    <Page
      quiet
      title={words.title}
      heading={<span lang={langs.blocking.title}>{words.title}</span>}
      back="/me"
      scene={<p lang={langs.blocking.text}>{blocked.length === 0 ? words.none : words.text}</p>}
    >
      <p role="status" lang={langs.blocking.did.blocked} data-step={did ? 'blocking.done' : undefined}>
        {did && <b>{words.did[did]}</b>}
      </p>
      <SafetyTroubleNote why={trouble} again={() => void flow.open()} />
      <Blocked page={state.data} flow={flow} />
      <Others page={state.data} flow={flow} />
    </Page>
  )
}

function Blocked({ page: { blocked, members, isWorking }, flow }: Props) {
  const [{ words: copy, langs }] = useLanguage()
  return (
    <ul className="lines">
      {blocked.map((one) => {
        const name = nameIn(members, one) ?? copy.somebody
        return (
          <li key={one.personId} className="row roomy-row" data-step="blocking.blocked">
            <b className="grow">{name}</b>
            <button
              className="choice"
              disabled={isWorking}
              onClick={() => void flow.unblock(one.personId)}
              aria-label={copy.blocking.unblockThem({ name })}
              lang={langs.blocking.unblock}
              data-step="blocking.unblock"
            >
              {copy.blocking.unblock}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function Others({ page, flow }: Props) {
  const [{ words: copy, langs }] = useLanguage()
  const [chosen, setChosen] = useState<Member | null>(null)
  const isBlocked = new Set(page.blocked.map(({ personId }) => personId))
  const others = page.members.filter(({ id }) => !isBlocked.has(id))
  const nameOf = ({ id, name, callName }: Member) =>
    nameIn(page.members, { personId: id, name }) ?? callName ?? copy.somebody
  if (others.length === 0) return null
  if (chosen && !isBlocked.has(chosen.id)) {
    const keep = () => {
      setChosen(null)
    }
    return <Sure who={chosen} name={nameOf(chosen)} page={page} flow={flow} keep={keep} />
  }
  return (
    <section className="stack">
      <h2 lang={langs.blocking.who}>{copy.blocking.who}</h2>
      <div className="choices">
        {others.map((one) => (
          <button
            key={one.id}
            className="choice"
            onClick={() => {
              setChosen(one)
            }}
            data-step="blocking.who"
          >
            {nameOf(one)}
          </button>
        ))}
      </div>
    </section>
  )
}

/** What it does is said before, because nobody is told afterwards. */
function Sure({ who, name, page, flow, keep }: Props & { who: Member; name: string; keep: () => void }) {
  const [{ words: copy, langs }] = useLanguage()
  const { ask, means, block, keep: no } = copy.blocking
  return (
    <section className="plainly" lang={langs.blocking.means}>
      <h2>{ask({ name })}</h2>
      <p data-step="blocking.means">{means}</p>
      <button
        className="press"
        disabled={page.isWorking}
        onClick={() => void flow.block(who.id).then(keep)}
        data-step="blocking.yes"
      >
        {block({ name })}
      </button>
      <button className="word" onClick={keep} data-step="blocking.keep">
        {no}
      </button>
      <WrongName kind="person" id={who.id} />
    </section>
  )
}
