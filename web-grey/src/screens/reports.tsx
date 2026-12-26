import { useReports } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { arrived } from '../dates'
import { NotNow, Page } from '../parts/page'
import { SafetyTroubleNote } from '../parts/safety-trouble'

/** What they reported: of what kind each is and when, and never what was in it. */
export function ReportsScreen() {
  const [{ words: copy, langs, tag }] = useLanguage()
  const [state, flow] = useReports()
  if (state.show !== 'ready') return <NotNow show={state.show} again={() => void flow.open()} />
  const { reports, isWorking, didTakeBack, trouble } = state.data
  const words = copy.reports
  return (
    <Page title={words.title} heading={<span lang={langs.reports.title}>{words.title}</span>} back="/me">
      <p className="soft" lang={langs.reports.text}>
        {reports.length === 0 ? words.none : words.text}
      </p>
      <p role="status" lang={langs.reports.done} data-step={didTakeBack ? 'report.taken-back' : undefined}>
        {didTakeBack && <b>{words.done}</b>}
      </p>
      <SafetyTroubleNote why={trouble} again={() => void flow.open()} />
      <ul className="lines">
        {reports.map(({ id, what, reportedAt }) => (
          <li key={id} className="row roomy-row" data-step="reports.report">
            <span className="grow" lang={langs.safety.things[what.kind]}>
              <b>{copy.safety.things[what.kind]}</b>
              <br />
              <span className="small soft">{arrived(reportedAt, copy.dates, tag)}</span>
            </span>
            <button
              className="chip"
              disabled={isWorking}
              onClick={() => void flow.takeBack(id)}
              lang={langs.report.takeBack}
              data-step="report.take-back"
            >
              {copy.report.takeBack}
            </button>
          </li>
        ))}
      </ul>
    </Page>
  )
}
