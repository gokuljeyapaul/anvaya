import { setTimeout } from 'node:timers/promises'
import { all, must, Said, setting } from '../github.js'
import { recordedIn } from './money.js'
import { settings } from './settings.js'

const FILE = 'integrate-with-ai.yml'
/** What the step is called that has the key, in every job that asks a model. */
export const STEP = 'Ask a model'
const PAGE = 100

const day = (/** @type {number} */ ago) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10)
/** Nothing older may go on, so counting from here misses nothing. */
export const yesterday = () => day(1)

/** @param {string} path @param {string} name */
async function pages(path, name) {
  const found = []
  for (let page = 1; ; page += 1) {
    const some = (await must('GET', `${path}&per_page=${String(PAGE)}&page=${String(page)}`))[name]
    found.push(...some)
    if (some.length < PAGE) return found
    // GitHub shows no more than a thousand. Whoever can't count to the end says no.
    if (found.length >= 1000) throw new Said('There are too many runs to count')
  }
}

/** @typedef {{ run: string, began: string, ended: string, ids: string[] }} Turn one job that asked, and every number it has */

/** @param {string} run @returns {Promise<Turn[]>} */
async function turnsOf(run) {
  /** @type {Map<string, Turn>} */
  const turns = new Map()
  for (const { id, name, steps } of await pages(`/actions/runs/${run}/jobs?filter=all`, 'jobs')) {
    const step = (steps ?? []).find((/** @type {any} */ one) => one.name === STEP)
    if (!step?.started_at || step.conclusion === 'skipped') continue
    // A job that wasn't tried again is listed with each try, and has the same time.
    const key = `${String(name)} ${String(step.started_at)}`
    const turn = turns.get(key) ?? {
      ...{ run, began: String(step.started_at), ended: String(step.completed_at ?? '') },
      ids: [],
    }
    turn.ids.push(String(Number(id)))
    turns.set(key, turn)
  }
  return [...turns.values()]
}

/** The runs that may have done something today: one from yesterday can go on over midnight. When it was last changed says nothing. */
async function runsToday() {
  const path = `/actions/workflows/${FILE}/runs?created=${encodeURIComponent(`>=${yesterday()}`)}`
  const runs = await pages(path, 'workflow_runs')
  return runs.filter(({ conclusion }) => conclusion !== 'skipped').map(({ id }) => String(Number(id)))
}

/** @param {string[]} runs */
const turnsIn = async (runs) => {
  const turns = []
  for (const run of runs) turns.push(...(await turnsOf(run)))
  return turns
}

/**
 * How many jobs asked a model today, for any pull request, in every try of every run. GitHub itself wrote that down, so
 * no code that ran beside it can change it, as it could an artifact.
 */
export const turnsToday = async () => (await turnsIn(await runsToday())).filter(({ began }) => began >= day(0)).length

/** What GitHub keeps of a job a moment after it ended may not be there yet. */
const [LATE_MS, WAIT_MS, LOOKS] = [120_000, 5_000, 4]

/** What this job paid, or null when it left no word. @param {Turn} turn */
async function paidIn({ ids, ended }) {
  for (let looks = 1; ; looks += 1) {
    const notices = []
    for (const id of ids) notices.push(...(await all(`/check-runs/${id}/annotations`)))
    const paid = recordedIn(notices)
    const isJustOver = Date.now() - Date.parse(ended) < LATE_MS
    if (paid !== null || !isJustOver || looks === LOOKS) return paid
    await setTimeout(WAIT_MS)
  }
}

/**
 * What this run paid at Token Factory, and all runs today, by what GitHub wrote down about each job. One that left no
 * word may have paid all that a run may, and then `isExact` is false.
 */
export async function paidSoFar() {
  const ours = setting('GITHUB_RUN_ID')
  const spent = { run: 0, today: 0, isExact: true }
  for (const turn of await turnsIn([...new Set([ours, ...(await runsToday())])])) {
    const isOurs = turn.run === ours
    const isToday = turn.began >= day(0)
    if (!isOurs && !isToday) continue
    const known = await paidIn(turn)
    const paid = known ?? settings.tokenFactory.most.run
    if (isOurs) spent.run += paid
    if (isToday) spent.today += paid
    if (isOurs && known === null) spent.isExact = false
  }
  return spent
}
