import { must } from '../github.js'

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
    if (found.length >= 1000) throw new Error('There are too many runs to count')
  }
}

/**
 * How many jobs asked a model today, for any pull request, in every try of every run. GitHub itself wrote that down, so
 * no code that ran beside it can change it, as it could an artifact.
 */
export async function turnsToday() {
  const today = day(0)
  const runs = await pages(
    `/actions/workflows/${FILE}/runs?created=${encodeURIComponent(`>=${yesterday()}`)}`,
    'workflow_runs',
  )
  const turns = new Set()
  for (const { id, conclusion, updated_at: last } of runs) {
    if (conclusion === 'skipped' || String(last) < today) continue
    const jobs = await pages(`/actions/runs/${String(Number(id))}/jobs?filter=all`, 'jobs')
    for (const job of jobs) {
      const step = (job.steps ?? []).find((/** @type {any} */ { name }) => name === STEP)
      // A job that wasn't tried again is listed with each try, and has the same time.
      const began = String(step?.started_at ?? '')
      if (step && step.conclusion !== 'skipped' && began >= today)
        turns.add(`${String(id)} ${String(job.name)} ${began}`)
    }
  }
  return turns.size
}
