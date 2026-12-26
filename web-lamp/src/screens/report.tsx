import { SafetyCategory, SafetyThing } from '@anvaya/shared'
import { useState } from 'react'
import { useReport } from '../../../web/src/flows'
import type { ReportState } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { Help, NeedHelp } from '../parts/help'
import { NothingHere } from '../parts/nothing-here'
import { Page } from '../parts/page'
import { SafetyTroubleNote } from '../parts/safety-trouble'
import { Link } from '../../../web-grey/src/router'

const PLACES = { post: 'posts', letter: 'letters', memory: 'memories' } as const

/** Said on the page, because nothing else shows that it is about a name. */
const NAMES = { person: true, circle: true, thread: true, tag: true }

/** At /report?post=…, or letter, memory, turn, person, circle, thread or tag. The address says no more than the one it comes from. */
export function ReportScreen({ asked }: { asked: URLSearchParams }) {
  const [[kind, id] = []] = asked
  const what = SafetyThing.safeParse({ kind, id })
  return what.success ? <Reporting what={what.data} /> : <NothingHere />
}

function Reporting({ what }: { what: SafetyThing }) {
  const [state, flow] = useReport(what)
  switch (state.show) {
    case 'choosing':
      return <Choosing state={state} send={flow.send} what={what} />
    case 'reported':
      return <Reported state={state} takeBack={flow.takeBack} />
    case 'taken_back':
      return <TakenBack needsAdmin={state.needsAdmin} back={placeOf(what)} />
  }
}

const placeOf = ({ kind, id }: SafetyThing) => (kind in PLACES ? `/${PLACES[kind as keyof typeof PLACES]}/${id}` : '/')

interface ChoosingProps {
  state: Extract<ReportState, { show: 'choosing' }>
  send: (category: SafetyCategory) => Promise<void>
  what: SafetyThing
}
function Choosing({ state: { isSending, trouble }, send, what }: ChoosingProps) {
  const [{ words: copy, langs }] = useLanguage()
  const [chosen, setChosen] = useState<SafetyCategory | null>(null)
  const { title, text, onlyAnAdmin, sending, send: go } = copy.report
  return (
    <Page quiet title={title} heading={<span lang={langs.report.title}>{title}</span>} back={placeOf(what)}>
      {what.kind in NAMES && (
        <p lang={langs.safety.things[what.kind]}>
          <b>{copy.safety.things[what.kind]}</b>
        </p>
      )}
      <p lang={langs.report.text}>{text}</p>
      <div className="choices" role="group" aria-label={title} lang={langs.safety.harm.other}>
        {SafetyCategory.options.map((one) => (
          <button
            key={one}
            className="choice"
            value={one}
            aria-pressed={chosen === one}
            onClick={() => {
              setChosen(one)
            }}
            data-step="report.kind"
          >
            {copy.safety.harm[one]}
          </button>
        ))}
      </div>
      {chosen === 'child_sexual' && (
        <p role="status" className="plainly" lang={langs.report.onlyAnAdmin} data-step="report.only-an-admin">
          {onlyAnAdmin}
        </p>
      )}
      {chosen === 'self_harm' && <Help forChild={false} />}
      <SafetyTroubleNote why={trouble} />
      <button
        className="press"
        disabled={chosen === null || isSending}
        onClick={() => {
          if (chosen) void send(chosen)
        }}
        lang={langs.report.send}
        data-step="report.send"
      >
        {isSending ? sending : go}
      </button>
      <NeedHelp />
    </Page>
  )
}

interface ReportedProps {
  state: Extract<ReportState, { show: 'reported' }>
  takeBack: () => Promise<void>
}
function Reported({ state: { needsAdmin, isWorking, trouble }, takeBack }: ReportedProps) {
  const [{ words: copy, langs }] = useLanguage()
  const { title, text, closed, list } = copy.report.done
  const inEnglish = langs.report.done.text
  return (
    <Page quiet title={title} heading={<span lang={inEnglish}>{title}</span>}>
      <p role="status" lang={inEnglish} data-step="report.done">
        {text} {needsAdmin && closed}
      </p>
      <p className="soft" lang={inEnglish}>
        {list}
      </p>
      <SafetyTroubleNote why={trouble} />
      <button
        className="word"
        disabled={isWorking}
        onClick={() => void takeBack()}
        lang={langs.report.takeBack}
        data-step="report.take-back"
      >
        {copy.report.takeBack}
      </button>
      <NeedHelp />
      <Link to="/" className="press">
        {copy.sent.done}
      </Link>
    </Page>
  )
}

function TakenBack({ needsAdmin, back }: { needsAdmin: boolean; back: string }) {
  const [{ words: copy, langs }] = useLanguage()
  const { title, text, closed } = copy.report.takenBack
  return (
    <Page quiet title={title} heading={<span lang={langs.report.takenBack.title}>{title}</span>}>
      <p role="status" lang={langs.report.takenBack.text} data-step="report.taken-back">
        {needsAdmin ? closed : text}
      </p>
      <Link to={needsAdmin ? '/' : back} className="press">
        {copy.sent.done}
      </Link>
    </Page>
  )
}
