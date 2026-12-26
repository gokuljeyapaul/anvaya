import type { Report, ReportId, SafetyCategory, SafetyThing } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold, madeOf } from './held'
import type { Flow } from './held'
import { createPage, troubleWith } from './page'
import type { PageState, PageTrouble, Refused } from './page'

/** `too_many_tries`: as many as one can do in a day. At `not_found` it isn't there for them any more. */
export type SafetyTrouble = 'too_many_tries' | PageTrouble
export const safetyTroubleWith = (error: Refused): SafetyTrouble =>
  error === 'too_many_tries' ? error : troubleWith(error)

export type ReportState =
  | { show: 'choosing'; isSending: boolean; trouble: SafetyTrouble | null }
  /**
   * It is hidden from them. `needsAdmin`: closed for everybody, and only an admin opens it again. Never say that somebody
   * was told, and never whom it was about.
   */
  | { show: 'reported'; needsAdmin: boolean; isWorking: boolean; trouble: SafetyTrouble | null }
  | { show: 'taken_back'; needsAdmin: boolean }

export interface ReportFlow extends Flow<ReportState> {
  /** Say before `child_sexual` that only an admin can open it again. */
  send: (category: SafetyCategory) => Promise<void>
  /** They see it again, if others can. */
  takeBack: () => Promise<void>
}

/** "Something is wrong here", about one thing that somebody else shared. */
export function createReport(call: Call, what: SafetyThing): ReportFlow {
  const state = hold<ReportState>({ show: 'choosing', isSending: false, trouble: null })
  let reportId: ReportId | null = null
  return {
    now: state.now,
    watch: state.watch,
    async send(category) {
      const before = state.now()
      if (before.show !== 'choosing' || before.isSending) return
      state.set({ show: 'choosing', isSending: true, trouble: null })
      const sent = await call('report', { what, category })
      if (!sent.ok) {
        state.set({ show: 'choosing', isSending: false, trouble: safetyTroubleWith(sent.error) })
        return
      }
      reportId = sent.data.id
      state.set({ show: 'reported', needsAdmin: category === 'child_sexual', isWorking: false, trouble: null })
    },
    async takeBack() {
      const before = state.now()
      if (before.show !== 'reported' || before.isWorking || reportId === null) return
      state.set({ ...before, isWorking: true, trouble: null })
      const done = await call('takeBackReport', { reportId })
      if (done.ok) state.set({ show: 'taken_back', needsAdmin: before.needsAdmin })
      else state.set({ ...before, isWorking: false, trouble: safetyTroubleWith(done.error) })
    },
  }
}

interface Said {
  isWorking: boolean
  didTakeBack: boolean
  trouble: SafetyTrouble | null
}
export interface ReportsPage extends Said {
  /** The last one first. It says of what kind each is and when, and never what was in it: that stays hidden. */
  reports: Report[]
}

export interface ReportsFlow extends Flow<PageState<ReportsPage>> {
  open: () => Promise<void>
  close: () => void
  takeBack: (reportId: ReportId) => Promise<void>
}

const PAGE = 50
/** Ten a day for half a year. */
const MOST_PAGES = 40

/** What they reported themselves. */
export function createReports(call: Call): ReportsFlow {
  const said = hold<Said>({ isWorking: false, didTakeBack: false, trouble: null })
  const page = createPage(() => allReports(call))
  const state = madeOf([page, said], (): PageState<ReportsPage> => {
    const seen = page.now()
    return seen.show === 'ready' ? { show: 'ready', data: { reports: seen.data, ...said.now() } } : seen
  })
  return {
    now: state.now,
    watch: state.watch,
    open: page.open,
    close: page.close,
    async takeBack(reportId) {
      if (said.now().isWorking) return
      said.set({ isWorking: true, didTakeBack: false, trouble: null })
      const done = await call('takeBackReport', { reportId })
      if (done.ok || done.error === 'not_found') await page.open()
      said.set({ isWorking: false, didTakeBack: done.ok, trouble: done.ok ? null : safetyTroubleWith(done.error) })
    },
  }
}

async function allReports(call: Call): Promise<Result<Report[]>> {
  const reports: Report[] = []
  let before: string | null = null
  for (let n = 0; n < MOST_PAGES; n += 1) {
    const page: Result<{ items: Report[]; next: string | null }> = await call('seeReports', {
      limit: PAGE,
      ...(before !== null && { before }),
    })
    if (!page.ok) return page
    reports.push(...page.data.items)
    before = page.data.next
    if (before === null) break
  }
  return { ok: true, data: reports }
}
