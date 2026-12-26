import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { commentText, issueText, MARKER, NOTES, seenAgain, withNote } from './comment.js'
import { designCalled } from './designs.js'
import { fingerprint } from './gaps.js'
import { all, must, print, pullNumber, runId, runUrl, setting } from './github.js'
import { isOurs, planIssues } from './issues.js'
import { assets, TAG } from './release.js'
import { assetName, kindOf, readResult } from './untrusted.js'

const LABEL = 'needs-backend'
const RESULT_MAX = 500_000
const number = pullNumber()

/** What the other job says that happened, or null. */
function result() {
  try {
    const file = join(setting('FILM'), 'result.json')
    const { size } = lstatSync(file)
    return lstatSync(file).isFile() && size <= RESULT_MAX ? readResult(readFileSync(file, 'utf8')) : null
  } catch {
    return null
  }
}

/** Where the pictures of this run are, by the name they had. */
async function pictures() {
  const begins = assetName({ number, run: runId() }, '')
  const at = `${setting('GITHUB_SERVER_URL')}/${setting('GITHUB_REPOSITORY')}/releases/download/${TAG}/`
  const ours = (await assets()).filter(({ name }) => name.startsWith(begins) && kindOf(name.slice(begins.length)))
  return new Map(ours.map(({ name }) => [name.slice(begins.length), at + name]))
}

/** @param {(before: string) => string} write */
async function comment(write) {
  const ours = (await all(`/issues/${number}/comments`)).find(
    (one) => isOurs(one) && String(one.body).startsWith(MARKER),
  )
  const body = write(ours ? String(ours.body) : '')
  if (ours) await must('PATCH', `/issues/comments/${Number(ours.id)}`, { body })
  else await must('POST', `/issues/${number}/comments`, { body })
}

/** @param {NonNullable<ReturnType<typeof readResult>>['designs']} designs */
async function issues(designs) {
  const seen = new Map(
    designs.toReversed().flatMap(({ id, gaps }) => gaps.map((gap) => [fingerprint(gap), { gap, design: id }])),
  )
  if (seen.size === 0) return []
  const gaps = [...seen.values()].map(({ gap }) => gap)
  const plan = planIssues(gaps, await all(`/issues?state=all&labels=${LABEL}`))
  for (const one of plan) {
    const design = seen.get(fingerprint(one.gap))?.design ?? ''
    const { title, body } = issueText(one.gap, { number, design, runUrl: runUrl() })
    if (one.what === 'new')
      one.number = Number((await must('POST', '/issues', { title, body, labels: [LABEL] })).number)
    if (one.what !== 'open') continue
    const before = String((await must('GET', `/issues/${Number(one.number)}`)).body)
    await must('PATCH', `/issues/${Number(one.number)}`, { body: seenAgain(before, body) })
  }
  return plan
}

/** @template T @param {Promise<T>} work @param {T} otherwise @param {string} what */
const orElse = (work, otherwise, what) =>
  work.catch((error) => {
    print(`${what}: ${error.message}`)
    process.exitCode = 1
    return otherwise
  })

const draft = setting('DRAFT')
if (setting('MAY') === 'write') await comment((before) => withNote(before, NOTES.write))
else if (setting('FILMS') === 'no') {
  // Somebody marked it ready. What was said about its films stays.
  if (draft !== 'was') await comment((before) => withNote(before, draft === 'made' ? NOTES.ready : NOTES.no))
} else {
  const found = draft === 'no' ? null : result()
  const text = {
    result: found,
    designs: setting('DESIGNS')
      .split(' ')
      .filter((id) => designCalled(id)),
    commit: setting('COMMIT'),
    runUrl: runUrl(),
    pictures: await orElse(pictures(), new Map(), 'No pictures'),
    issues: await orElse(issues(found?.designs ?? []), [], 'No issues'),
    note:
      draft === 'was'
        ? ''
        : draft === 'made'
          ? setting('ACTION') === 'ready_for_review'
            ? NOTES.ready
            : NOTES.made
          : NOTES.no,
  }
  await comment(() => commentText(text))
}
print('Told.')
