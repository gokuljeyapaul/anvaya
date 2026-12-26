import type { AdminCase, AdminRecord } from '@anvaya/shared'
import { useState } from 'react'
import type { AdminState, Because, Evidence, useAdmin } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { AdminTroubleNote } from './admin-trouble'
import { Page } from './page'

type Flow = ReturnType<typeof useAdmin>[1]
type One = Extract<AdminState, { show: 'case' }>
interface Props {
  state: One
  flow: Flow
}

/** One thing that waits. Nothing of what was shared is in sight before a tap, and never in the title or the address. */
export function AdminCasePage({ state, flow }: Props) {
  const [{ words: copy, langs }] = useLanguage()
  const { one, evidence, trouble } = state
  const words = copy.admin
  return (
    <Page title={words.why[one.why]} heading={<span lang={langs.admin.why.child}>{words.why[one.why]}</span>}>
      <div className="col roomy" lang={langs.admin.title}>
        <About one={one} />
        <AdminTroubleNote why={trouble} />
        {evidence ? <Shown evidence={evidence} /> : <Look state={state} flow={flow} />}
        <Decide state={state} flow={flow} />
        {(one.why === 'child' || one.why === 'order') && <Whose state={state} flow={flow} />}
        <button className="plain" onClick={() => void flow.back()} data-step="admin.back">
          {words.back}
        </button>
      </div>
    </Page>
  )
}

function About({ one }: { one: AdminCase }) {
  const [{ words: copy }] = useLanguage()
  const { reasons, reason, noReasons, heldBefore, inYourCircle, invitation } = copy.admin
  const { things, harm } = copy.safety
  return (
    <>
      <p>
        {one.kind === 'invitation' ? invitation : things[one.kind]}
        {one.about && (
          <>
            <br />
            <b>{harm[one.about]}</b>
          </>
        )}
      </p>
      <section className="card outlined">
        <h2>{reasons}</h2>
        {one.reasons.length === 0 && <p className="soft">{noReasons}</p>}
        <ul>
          {one.reasons.map((why) => (
            <li key={why}>{reason[why]}</li>
          ))}
        </ul>
        {one.heldBefore > 0 && <p className="small soft">{heldBefore({ count: one.heldBefore })}</p>}
        {one.inYourCircle && <p className="small soft">{inYourCircle}</p>}
      </section>
    </>
  )
}

/** For what may be about a child, one more tap, so that nobody sees it by accident. */
function Look({ state: { one, isWorking }, flow }: Props) {
  const [{ words: copy }] = useLanguage()
  const [isAsking, setIsAsking] = useState(false)
  const { look, written, child } = copy.admin
  const mayShowAChild = one.why === 'child' || one.about === 'child_sexual'
  if (isAsking) {
    return (
      <section className="card outlined">
        <h2>{child.title}</h2>
        <p>{child.text}</p>
        <button className="big" disabled={isWorking} onClick={() => void flow.look(true)} data-step="admin.child-yes">
          {child.yes}
        </button>
        <button
          className="plain"
          onClick={() => {
            setIsAsking(false)
          }}
          data-step="admin.child-no"
        >
          {child.no}
        </button>
      </section>
    )
  }
  return (
    <div className="col tight">
      <button
        className="big quiet"
        disabled={isWorking}
        onClick={() => {
          if (mayShowAChild) setIsAsking(true)
          else void flow.look()
        }}
        data-step="admin.look"
      >
        {look}
      </button>
      <span className="small soft middle">{written}</span>
    </div>
  )
}

function Shown({ evidence: { words, files } }: { evidence: Evidence }) {
  const [{ words: copy }] = useLanguage()
  return (
    <section className="col" aria-label={copy.admin.evidence} data-step="admin.evidence">
      <h2>{copy.admin.evidence}</h2>
      {words !== null && <p className="quote written">{words}</p>}
      {words === null && files.length === 0 && <p className="soft">{copy.admin.empty}</p>}
      {files.map((file) => (
        <File key={file.url} file={file} />
      ))}
    </section>
  )
}

function File({ file: { kind, url } }: { file: Evidence['files'][number] }) {
  const [{ words: copy }] = useLanguage()
  const [isBroken, setIsBroken] = useState(false)
  if (isBroken) return <p className="tile">{copy.admin.broken}</p>
  const label = copy.admin.evidence
  const shared = {
    src: url,
    onError: () => {
      setIsBroken(true)
    },
  }
  switch (kind) {
    case 'voice':
    case 'voice_sample':
      return <audio {...shared} controls preload="none" aria-label={label} />
    case 'video':
      return <video {...shared} className="seen" controls playsInline preload="metadata" aria-label={label} />
    case 'picture':
    case 'page':
      return <img {...shared} className="seen" alt={label} referrerPolicy="no-referrer" />
  }
}

/** Letting it be seen needs a look. Keeping it closed is always safe. */
function Decide({ state: { one, evidence, isWorking }, flow }: Props) {
  const [{ words: copy }] = useLanguage()
  const { open, closed, notYours } = copy.admin
  if (!one.mayDecide) return <p>{notYours}</p>
  return (
    <div className="col">
      <button className="big" disabled={isWorking} onClick={() => void flow.decide('closed')} data-step="admin.closed">
        {closed}
      </button>
      {evidence && (
        <button
          className="big quiet"
          disabled={isWorking}
          onClick={() => void flow.decide('open')}
          data-step="admin.open"
        >
          {open}
        </button>
      )}
    </div>
  )
}

const REASONS: Because[] = ['police_report', 'court_order', 'child_in_danger'] satisfies AdminRecord['because'][]

function Whose({ state: { whose, isWorking }, flow }: Props) {
  const [{ words: copy }] = useLanguage()
  const { title, text, noEmail } = copy.admin.whose
  if (whose) {
    return (
      <section className="card outlined" data-step="admin.whose">
        <h2>{title}</h2>
        {whose.map(({ as, personId, name, email }) => (
          <p key={`${as} ${personId}`}>
            <b>{name}</b>
            <br />
            {email ?? noEmail}
            <br />
            <span className="small soft">{personId}</span>
          </p>
        ))}
      </section>
    )
  }
  return (
    <details className="help">
      <summary data-step="admin.whose">{title}</summary>
      <div className="col">
        <p>{text}</p>
        {REASONS.map((because) => (
          <button
            key={because}
            className="chip"
            disabled={isWorking}
            onClick={() => void flow.askWhose(because)}
            data-step="admin.because"
          >
            {copy.admin.because[because]}
          </button>
        ))}
      </div>
    </details>
  )
}
