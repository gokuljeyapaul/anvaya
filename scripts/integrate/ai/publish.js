import { all, must, print, setting } from '../github.js'
import { isOurs } from '../issues.js'
import { bestRound, commentFor, MARKER } from './comment.js'
import { findDesign } from './design.js'
import { stateAfter, triedIn } from './files.js'
import { openRepository } from './git.js'
import { problemsWith } from './rules.js'
import { settings } from './settings.js'

// Knows neither the key nor anything it would have to run. It never writes to the branch of the pull request.
const [number, commit] = [Number(setting('NUMBER')), setting('COMMIT')]
const plays = setting('PLAYS').split(' ')

const last = Array.from({ length: settings.rounds }, (_, i) => stateAfter(i + 1)).findLast((state) => state !== null)
if (!last) throw new Error('No round left anything')
const now = { state: last, tried: last.usable ? triedIn(last.round, plays[last.round - 1] ?? '') : null }
const best = bestRound([...last.before, now])

/** The rules are asked again, because the files came through a run that played the pull request. */
function push() {
  if (!best) return false
  const repository = openRepository(setting('GITHUB_WORKSPACE'))
  repository.fetch(commit)
  const { files, folders, others } = findDesign(repository, commit, setting('DESIGN'))
  const { changes } = best.state
  if (problemsWith({ before: files, after: changes, folders, others }).length > 0) return false
  const message = `Connect the screens of #${String(number)} to the backend\n\nWritten by a model and played in rehearsal. The owners decide what comes of it.\n`
  const made = repository.commit({ parent: commit, changes, message })
  repository.push(made, `integrated/${String(number)}`, setting('GITHUB_TOKEN'))
  return true
}

const pushed = push()
const state = { ...last, number, sha: setting('HEAD') }
const body = commentFor({ repository: setting('GITHUB_REPOSITORY'), commit, best, last: state, pushed })
const path = `/issues/${String(number)}/comments`
const ours = (await all(path)).find((one) => isOurs(one) && String(one.body).startsWith(MARKER))
if (ours) await must('PATCH', `/issues/comments/${String(Number(ours.id))}`, { body })
else await must('POST', path, { body })
print(pushed ? 'The branch is there, and the comment too.' : 'There is no branch, only a comment.')
