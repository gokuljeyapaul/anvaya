import { all, must, print, setting } from '../github.js'
import { isOurs } from '../issues.js'
import { bestRound, commentFor, MARKER } from './comment.js'
import { findDesign } from './design.js'
import { remarksLeft, stateAfter, triedIn } from './files.js'
import { openRepository } from './git.js'
import { problemsWith } from './rules.js'
import { settings } from './settings.js'

// Knows neither the key nor anything it would have to run. It never writes to the branch of the pull request.
const [number, head] = [Number(setting('NUMBER')), setting('HEAD')]
const plays = setting('PLAYS').split(' ')

const last = Array.from({ length: settings.rounds }, (_, i) => stateAfter(i + 1)).findLast((state) => state !== null)

/** @returns {{ commit: string | null, best: ReturnType<typeof bestRound> }} */
function publish(/** @type {NonNullable<typeof last>} */ last) {
  const repository = openRepository(setting('GITHUB_WORKSPACE'))
  repository.fetch(setting('MAIN'), head)
  const together = repository.together(setting('MAIN'), head)
  if (together === null) throw new Error('It can’t be put together with main any more')
  const { files, folders, others } = findDesign(repository, together, setting('DESIGN'))
  const now = { state: last, tried: last.usable ? triedIn(last, files, plays[last.round - 1] ?? '') : null }
  const best = bestRound([...last.before, now])

  const { changes } = best?.state ?? { changes: {} }
  // The rules are asked again, because the files came through a run that played the pull request.
  const wrong = problemsWith({ before: files, after: changes, folders, others })
  if (!best || wrong.length > 0) return { commit: null, best }
  const message = `Connect the screens of #${String(number)} to the backend\n\nWritten by a model and played in rehearsal. The owners decide what comes of it.\n`
  // On top of the designer's own commit, with nothing of main in it.
  const commit = repository.commit(repository.change(head, changes), head, message)
  repository.push(commit, `integrated/${String(number)}`, setting('GITHUB_TOKEN'))
  return { commit, best }
}

const { commit, best } = last ? publish(last) : { commit: null, best: null }
const state = last ? { ...last, number, sha: head } : null
const body = commentFor({
  repository: setting('GITHUB_REPOSITORY'),
  commit,
  best,
  last: state,
  backend: remarksLeft(),
})
const path = `/issues/${String(number)}/comments`
const ours = (await all(path)).find((one) => isOurs(one) && String(one.body).startsWith(MARKER))
if (ours) await must('PATCH', `/issues/comments/${String(Number(ours.id))}`, { body })
else await must('POST', path, { body })
print(commit ? 'The branch is there, and the comment too.' : 'There is no branch, only a comment.')
