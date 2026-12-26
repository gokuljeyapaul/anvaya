import type { AdminRecord } from '@anvaya/shared'
import type { AdminState, useAdmin } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { arrived, atTime } from '../../../web-grey/src/dates'
import { AdminTroubleNote } from './admin-trouble'
import { Page } from './page'

type Flow = ReturnType<typeof useAdmin>[1]
interface RecordsProps {
  state: Extract<AdminState, { show: 'records' }>
  flow: Flow
}

/** What both of them did, without a name or a word of any family. */
export function AdminRecords({ state: { records, me, hasMore, isWorking, trouble }, flow }: RecordsProps) {
  const [{ words: copy, langs }] = useLanguage()
  const { records: words, older, back } = copy.admin
  return (
    <Page quiet title={words.title} heading={<span lang={langs.admin.records.title}>{words.title}</span>}>
      <div className="stack roomy" lang={langs.admin.records.text}>
        <p className="soft">{words.text}</p>
        <AdminTroubleNote why={trouble} />
        <ul className="lines">
          {records.map((one) => (
            <Line key={one.id} one={one} isMine={one.by === me} isWorking={isWorking} choose={flow.choose} />
          ))}
        </ul>
        {hasMore && (
          <button className="press other" disabled={isWorking} onClick={() => void flow.more()} data-step="admin.older">
            {older}
          </button>
        )}
        <button className="word" onClick={() => void flow.back()} data-step="admin.back">
          {back}
        </button>
      </div>
    </Page>
  )
}

interface LineProps {
  one: AdminRecord
  isMine: boolean
  isWorking: boolean
  choose: Flow['choose']
}
function Line({ one, isMine, isWorking, choose }: LineProps) {
  const [{ words: copy, tag }] = useLanguage()
  const words = copy.admin.records
  const { caseId } = one
  return (
    <li className="row roomy-row" data-step="admin.record">
      <span className="grow">
        <b>{one.forGood ? words.forGood : words.did[one.did]}</b>
        <br />
        <Details one={one} />
        <span className="small soft">
          {isMine ? words.you : words.other}, {arrived(one.at, copy.dates, tag)}, {atTime(one.at)(tag)}
        </span>
      </span>
      {caseId && (
        <button
          className="choice"
          disabled={isWorking}
          onClick={() => void choose(caseId)}
          data-step="admin.record-case"
        >
          {words.see}
        </button>
      )}
    </li>
  )
}

function Details({ one: { of, because, reason, inTheirCircle } }: { one: AdminRecord }) {
  const [{ words: copy }] = useLanguage()
  const words = copy.admin
  const lines = [
    of && words.records.of[of],
    because && words.because[because],
    reason && words.reasonOf[reason],
    inTheirCircle && words.records.theirCircle,
  ].filter(Boolean)
  return lines.map((line) => (
    <span key={String(line)} className="small">
      {line}
      <br />
    </span>
  ))
}
