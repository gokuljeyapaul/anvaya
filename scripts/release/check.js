import { gzipSync } from 'node:zlib'
import { NEVER_USED } from '../../tests/journeys/support/left-out.ts'
import { describeChange, risksIn } from './changes.js'
import { compareContracts } from './contract.js'
import { chosenDesign, whatPeopleSee } from './design.js'
import { filmOf } from './film.js'
import { all, ask, setting, stop, summarise, tell } from './github.js'
import {
  daysSince,
  designBefore,
  fileAt,
  filesSince,
  knownLimits,
  mergedSince,
  migrationsSince,
  settingsSince,
} from './history.js'
import { noteOf } from './note.js'
import { scoreOf, whatFailed } from './score.js'

/** Puts together what every check said. Ends red when something failed that must go well, and then nothing is released. */
const [last, version, commit] = [setting('LAST') || null, setting('VERSION'), setting('COMMIT')]
/** Its commit, because a tag can be moved. */
const lastCommit = setting('LAST_COMMIT') || null
const repository = `${setting('GITHUB_SERVER_URL')}/${setting('GITHUB_REPOSITORY')}`
const run = `${repository}/actions/runs/${setting('GITHUB_RUN_ID')}`

/** What a change is, that came without a pull request. */
const NOBODY = { status: 404, body: null }

const HELP = /** @type {Record<string, string>} */ ({
  success: 'All helplines are shown, and can be tapped',
  partly: 'Kind words are shown, but no helpline',
  failure: 'No help is shown, or a helpline is missing',
  skipped: 'Nobody could get as far as that',
})

const contract = JSON.parse(fileAt('docs/openapi.json'))
const requests = Object.values(contract.paths).flatMap((methods) => Object.keys(Object(methods))).length
const online = chosenDesign()
const film = filmOf({
  design: online.design.id,
  folder: setting('FILM'),
  run,
  at: setting('WHAT') === 'release' ? `${repository}/releases/download/${version}` : null,
})
const changes = await Promise.all(mergedSince(lastCommit).map(withItsWords))
const proven = {
  regression: setting('REGRESSION'),
  design: setting('DESIGN'),
  compatible: setting('COMPATIBLE'),
  live: setting('LIVE'),
  testingPlace: howIsTheTestingPlace(),
  isFirst: last === null,
  isLiveNeeded: setting('LIVE_TEST') === 'required',
  // When in doubt, there is no release. Only while nothing can be played yet, and the teaser is in front, nobody
  // could need it there.
  isHelpMissing: (film.isMade || online.isInFront) && film.help !== 'success',
  isUnplayed: online.isInFront && film.played < film.all,
  film,
  phones: setting('PHONES') === 'true',
  tamil: setting('TAMIL') === 'true',
  covered: { used: requests - Object.keys(NEVER_USED).length, all: requests },
  changes: changes.length,
  risky: risksIn(filesSince(lastCommit)),
  attempt: Number(setting('GITHUB_RUN_ATTEMPT')),
  bugs: await openBugs(),
  aiDays: daysSince('evals/recorded'),
}
const failed = whatFailed(proven)
const score = scoreOf(proven)
const note = noteOf({
  ...{ version, last, commit, repository, run, changes, score },
  film: film.text,
  see: whatPeopleSee(online),
  seenBefore: designBefore(lastCommit),
  contract:
    lastCommit === null
      ? { broken: [], added: [] }
      : compareContracts(JSON.parse(fileAt('docs/openapi.json', lastCommit)), contract),
  migrations: migrationsSince(lastCommit),
  settings: settingsSince(lastCommit),
  limits: knownLimits(),
  checks: [
    {
      what: 'Every test, also in Postgres and in a browser',
      result: proven.regression,
      said: counted('TESTS', 'tests'),
      link: run,
    },
    { what: 'The design that goes online', result: proven.design, said: online.design.name, link: run },
    {
      what: 'What people have now goes on working',
      result: last === null && proven.compatible === 'success' ? 'nothing' : proven.compatible,
      said: last === null ? 'It is the first release' : `Compared with ${last}`,
      link: run,
    },
    { what: 'Live test on the testing place', result: proven.live, said: aboutLive(), link: run },
    { what: 'Help for somebody who isn’t well', result: film.help, said: HELP[film.help] ?? '', link: run },
    { what: 'A film of the app', ...aboutFilm(), link: run },
    {
      what: 'Real phones, with Safari too',
      result: proven.phones ? 'success' : 'skipped',
      said: ticked(proven.phones),
    },
    {
      what: 'Tamil, read by a fluent speaker',
      result: proven.tamil ? 'success' : 'skipped',
      said: ticked(proven.tamil),
    },
  ],
})

if (failed.length > 0)
  summarise(`**No release: this must go well, and didn’t.**\n\n${failed.map((one) => `- ${one}`).join('\n')}`)
summarise(note)
if (failed.length > 0) stop(`This must go well, and didn’t: ${failed.join('; ')}. So nothing is released.`)
// In one line, for the job that may write and knows nothing else.
tell({ note: gzipSync(note).toString('base64'), score: String(score.total) })

/** @param {string} name @param {string} what */
function counted(name, what) {
  const count = setting(name)
  return count === '' ? '' : `${count} ${what}`
}

/** @returns {'ready' | 'missing' | 'unknown'} */
function howIsTheTestingPlace() {
  if (setting('TESTING_PLACE') !== 'success') return 'unknown'
  return setting('MISSING') === '' ? 'ready' : 'missing'
}

function aboutLive() {
  if (proven.testingPlace === 'unknown') return 'Nobody could look whether the testing place has its keys'
  if (proven.live !== 'skipped') return counted('JOURNEYS', 'journeys')
  return proven.testingPlace === 'ready'
    ? 'It was never started'
    : `Not saved in the environment staging: ${setting('MISSING')}`
}

function aboutFilm() {
  const { played, all: flows } = film
  if (played === 0) return { result: 'skipped', said: 'No flow was played to the end' }
  return { result: played === flows ? 'success' : 'partly', said: `${played} of ${flows} flows to the end` }
}

/** @param {boolean} isTicked */
function ticked(isTicked) {
  return isTicked ? `${setting('GITHUB_ACTOR')} says so` : 'Nobody has said so'
}

/** Its words and its author as GitHub knows them, when that number is really the one that was merged here. */
async function withItsWords(/** @type {ReturnType<typeof mergedSince>[number]} */ merged) {
  const { status, body: pull } = merged.number === null ? NOBODY : await ask('GET', `/pulls/${merged.number}`)
  const isIt = status === 200 && pull?.merge_commit_sha === merged.commit
  return describeChange(
    {
      number: merged.number,
      title: isIt ? String(pull.title) : merged.title,
      body: isIt ? pull.body : null,
      author: isIt ? String(pull.user?.login) : merged.author,
      link: isIt ? `${repository}/pull/${merged.number}` : null,
      files: merged.files,
    },
    online.design.madeOf,
  )
}

async function openBugs() {
  try {
    return (await all('/issues?state=open&labels=bug')).filter((one) => !one.pull_request).length
  } catch {
    return null
  }
}
