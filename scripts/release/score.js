/**
 * How sure we are of a release. The owners decide what each line is worth: change it here and nowhere else. Together
 * they are 100. Whatever must go well is no line of it, because without that there is no release at all.
 */
export const WEIGHTS = {
  /** Every test. */
  tests: 20,
  /** The comparison with what is live. */
  compatible: 10,
  live: 15,
  film: 10,
  phones: 10,
  covered: 8,
  risk: 8,
  tamil: 5,
  size: 4,
  bugs: 4,
  reruns: 3,
  ai: 3,
}
const FEW_CHANGES = 10
const SOME_CHANGES = 30
const EACH_RISK = 2
const FRESH_DAYS = 30
const OLD_DAYS = 90

/**
 * What GitHub says of a job: `success`, `failure`, `cancelled` or `skipped`.
 *
 * @typedef {object} Proven
 * @property {string} regression
 * @property {string} compatible
 * @property {string} design whether the one that goes online could be built, and is complete where it has to be
 * @property {string} live
 * @property {'ready' | 'missing' | 'unknown'} testingPlace whether its keys are saved. Unknown when nobody could look
 * @property {boolean} isFirst so there was nothing to compare with
 * @property {boolean} isLiveNeeded
 * @property {boolean} isHelpMissing people get screens, and whoever isn't well wasn't seen to get every helpline
 * @property {boolean} isUnplayed a design would be in front, and not every flow of it was played to the end
 * @property {{ played: number, all: number }} film how many flows of the app were played to the end
 * @property {boolean} phones an owner tried it on real phones, and says so
 * @property {boolean} tamil the same for a fluent speaker
 * @property {{ used: number, all: number }} covered requests that a journey uses
 * @property {number} changes
 * @property {string[]} risky what the changes touch
 * @property {number} attempt how often this was run
 * @property {number | null} bugs open ones. Null when GitHub didn't say
 * @property {number | null} aiDays since the real AI was last asked
 *
 * @typedef {{ what: string, points: number, most: number, why: string, raise: string }} Line
 */

/** Everything that must go well and didn't. @param {Proven} proven @returns {string[]} */
export function whatFailed(proven) {
  const { regression, design, compatible, live, isLiveNeeded, testingPlace, isHelpMissing, isUnplayed } = proven
  // Without its keys there is no live test. Everything else has to be known.
  const isLeftOut = live === 'skipped' && testingPlace === 'missing' && !isLiveNeeded
  const isFine = isLeftOut || (live === 'success' && testingPlace !== 'unknown')
  return [
    ...(regression === 'success' ? [] : ['Every test']),
    ...(design === 'success' ? [] : ['The design that goes online is there and complete']),
    ...(compatible === 'success' ? [] : ['What people have now goes on working']),
    ...(isFine ? [] : ['The live test on the testing place']),
    ...(isHelpMissing ? ['Help for somebody who isn’t well'] : []),
    ...(isUnplayed ? ['Every flow of the design that would be in front, played to its end'] : []),
  ]
}

/** @param {Proven} proven @returns {{ total: number, lines: Line[] }} */
export function scoreOf(proven) {
  const lines = [
    line('Every test', WEIGHTS.tests, 1, 'It went well', ''),
    ofComparison(proven.isFirst),
    tested('The real database, storage and sign-in', WEIGHTS.live, proven.live === 'success', [
      'The live test went well',
      'Save the keys of the testing place, as docs/GOING_LIVE.md says',
    ]),
    ofFilm(proven.film),
    tested('Real phones, with Safari too', WEIGHTS.phones, proven.phones, [
      'An owner says so',
      'Try it on an iPhone and on an Android phone, and tick it when you run Release',
    ]),
    tested('Tamil, read by a fluent speaker', WEIGHTS.tamil, proven.tamil, [
      'An owner says so',
      'Ask somebody who speaks it, and tick it when you run Release',
    ]),
    ofRequests(proven.covered),
    ofSize(proven.changes),
    ofRisk(proven.risky),
    ofTries(proven.attempt),
    ofBugs(proven.bugs),
    ofAi(proven.aiDays),
  ]
  return { total: lines.reduce((sum, { points }) => sum + points, 0), lines }
}

/** @param {string} what @param {number} most @param {number} share from 0 to 1 @param {string} why @param {string} raise @returns {Line} */
function line(what, most, share, why, raise) {
  const points = Math.round(most * Math.min(1, Math.max(0, share)))
  return { what, points, most, why, raise: points < most ? raise : '' }
}

/** @param {string} what @param {number} most @param {boolean} isTested @param {[string, string]} said */
const tested = (what, most, isTested, [why, raise]) =>
  line(what, most, isTested ? 1 : 0, isTested ? why : 'Not tested', raise)

/** Rounds down: only everything is enough for every point. @param {number} most @param {number} some @param {number} all */
const shareOf = (most, some, all) => (all === 0 ? 0 : Math.floor((most * some) / all) / most)

/** @param {Proven['film']} film */
function ofFilm({ played, all }) {
  const why = played === 0 ? 'Not tested' : `${played} of ${all} flows played to the end`
  const raise = 'Build the screens of every flow, with the step names in docs/FRONTEND.md'
  return line('A film of the app, played to its end', WEIGHTS.film, shareOf(WEIGHTS.film, played, all), why, raise)
}

/** @param {boolean} isFirst */
const ofComparison = (isFirst) =>
  line(
    'What people have now goes on working',
    WEIGHTS.compatible,
    isFirst ? 0 : 1,
    isFirst ? 'The first release, so nothing to compare' : 'It went well',
    'Nothing to do: the next release has this one to compare with',
  )

/** @param {Proven['covered']} covered */
function ofRequests({ used, all }) {
  const points = shareOf(WEIGHTS.covered, used, all)
  const raise = 'Add a journey for the others, in tests/journeys'
  return line('Requests that a journey uses', WEIGHTS.covered, points, `${used} of ${all}`, raise)
}

/** @param {number} changes */
function ofSize(changes) {
  const share = changes <= FEW_CHANGES ? 1 : changes <= SOME_CHANGES ? 0.5 : 0
  return line('How much changed', WEIGHTS.size, share, `${changes} changes`, 'Release more often, with less in each')
}

/** @param {string[]} risky */
function ofRisk(risky) {
  const share = 1 - (risky.length * EACH_RISK) / WEIGHTS.risk
  const why = risky.length === 0 ? 'Nothing of that kind' : `It touches ${risky.join(', ')}`
  return line('What could hurt most', WEIGHTS.risk, share, why, 'Release such changes on their own')
}

/** @param {number} attempt */
const ofTries = (attempt) =>
  line(
    'Went well at the first try',
    WEIGHTS.reruns,
    attempt === 1 ? 1 : 0,
    attempt === 1 ? 'Yes' : `No, at try number ${attempt}`,
    'Find out what failed before, and run Release anew',
  )

/** @param {number | null} bugs */
function ofBugs(bugs) {
  const why = bugs === null ? 'Not known' : `${bugs} open issues with the label "bug"`
  return line(
    'Bugs we know of',
    WEIGHTS.bugs,
    bugs === null ? 0 : 1 - bugs / WEIGHTS.bugs,
    why,
    'Repair and close them',
  )
}

/** @param {number | null} days */
function ofAi(days) {
  const share = days === null || days > OLD_DAYS ? 0 : days <= FRESH_DAYS ? 1 : 1 / 3
  const why = days === null ? 'Not known' : `${days} days ago`
  return line('The real AI was last asked', WEIGHTS.ai, share, why, 'Record its answers again, as evals/README.md says')
}
