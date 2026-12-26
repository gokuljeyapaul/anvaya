import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { mainNow, readBackend, verified } from './backend.js'
import { gapsOf } from './both.js'
import { commentText, issueText, madeBy, MARKER, NOTES, seenAgain, withNote } from './comment.js'
import { designCalled } from './designs.js'
import { fingerprint } from './gaps.js'
import { all, must, print, pullNumber, runId, runUrl, setting } from './github.js'
import { isOurs, olderThan, planIssues } from './issues.js'
import { standingStill } from './now.js'
import { assets, TAG } from './release.js'
import { assetName, kindOf, readResult } from './untrusted.js'

const LABEL = 'needs-backend'
// Not by the label, because somebody may have taken that off.
const EVERY_ISSUE = '/issues?state=all'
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

const old = (await all(`/issues/${number}/comments`)).find((one) => isOurs(one) && String(one.body).startsWith(MARKER))
const before = old ? String(old.body) : ''

/** @param {string} body */
const comment = (body) =>
  old
    ? must('PATCH', `/issues/comments/${Number(old.id)}`, { body })
    : must('POST', `/issues/${number}/comments`, { body })

/** @param {import('./gaps.js').Gap} gap @param {object} issue */
async function openIssue(gap, issue) {
  const ours = Number((await must('POST', '/issues', issue)).number)
  // The film of another pull request may have opened the same one since we looked. The older stays.
  const older = olderThan(gap, ours, await all(EVERY_ISSUE))
  if (older === undefined) return ours
  const body = `The same as #${String(Number(older))}, opened at the same moment.\n`
  await must('PATCH', `/issues/${ours}`, { body, state: 'closed', state_reason: 'not_planned' })
  return Number(older)
}

/** @param {NonNullable<ReturnType<typeof readResult>>['designs']} designs */
async function issues(designs) {
  const seen = new Map(
    designs
      .toReversed()
      .flatMap((design) => gapsOf(design).map((gap) => [fingerprint(gap), { gap, design: design.id }])),
  )
  if (seen.size === 0) return []
  const gaps = [...seen.values()].map(({ gap }) => gap)
  const plan = planIssues(gaps, await all(EVERY_ISSUE))
  for (const one of plan) {
    const design = seen.get(fingerprint(one.gap))?.design ?? ''
    const { title, body } = issueText(one.gap, { number, design, runUrl: runUrl() })
    if (one.what === 'new') one.number = await openIssue(one.gap, { title, body, labels: [LABEL] })
    if (one.what !== 'open') continue
    const before = String((await must('GET', `/issues/${Number(one.number)}`)).body)
    await must('PATCH', `/issues/${Number(one.number)}`, { body: seenAgain(before, body) })
  }
  return plan
}

/** What it changes besides its screens, as the job that split it saw it. */
async function backend() {
  const commit = setting('COMMIT')
  const { backend: files, ...parts } = await readBackend(setting('MAIN') || (await mainNow()), commit)
  const all = { files: files.map(({ path }) => path), ...parts, branch: setting('BRANCH') }
  return { ...all, verified: await verified(commit) }
}

/** @template T @param {Promise<T>} work @param {T} otherwise @param {string} what */
const orElse = (work, otherwise, what) =>
  work.catch((error) => {
    print(`${what}: ${error.message}`)
    process.exitCode = 1
    return otherwise
  })

const draft = ['was', 'made'].includes(setting('DRAFT')) ? setting('DRAFT') : 'no'
const isReady = setting('ACTION') === 'ready_for_review'

/** What is said about being a draft. */
function note() {
  if (draft === 'no') return NOTES.no
  if (draft === 'was') return ''
  return isReady ? NOTES.ready : NOTES.made
}

async function tell() {
  // Nothing was tried, so it mustn't look as if all were well.
  if (draft === 'no') process.exitCode = 1
  if (setting('FILMS') === 'no') {
    // Somebody marked it ready. What was said about its films stays.
    if (draft !== 'was') await comment(withNote(before, note()))
    return
  }
  const found = draft === 'no' ? null : result()
  const text = {
    ...{ result: found, commit: setting('COMMIT'), runUrl: runUrl(), note: note() },
    designs: setting('DESIGNS')
      .split(' ')
      .filter((id) => designCalled(id)),
    pictures: await orElse(pictures(), new Map(), 'No pictures'),
    backend: draft === 'no' ? null : await orElse(backend(), null, 'Nothing about the backend'),
    ...{ number, home: `${setting('GITHUB_SERVER_URL')}/${setting('GITHUB_REPOSITORY')}` },
    issues: await orElse(issues(found?.designs ?? []), [], 'No issues'),
  }
  await comment(commentText(text))
}

const standing = await standingStill()
if (standing === 'unknown') {
  process.exitCode = 1
  await comment(withNote(before, NOTES.unknown))
} else if (setting('MAY') === 'write' && standing === 'write') await comment(withNote(before, NOTES.write))
else if (setting('MAY') === 'write' || standing !== 'owners')
  print('This isn’t for owners any more, or there is a newer commit.')
else if (madeBy(before) > Number(setting('GITHUB_RUN_ID'))) print('A newer run has told already.')
else await tell()
print('Done.')
