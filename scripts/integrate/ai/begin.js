import { designsIn } from '../designs.js'
import { all, event, must, print, say, setting } from '../github.js'
import { askNow } from './now.js'
import { settings } from './settings.js'

// Runs before any key and before any code of the pull request is anywhere near. In doubt nothing is started.
const { workflow_run: film } = event()
// After a film, or by hand with the number of a pull request.
const number = Number(film ? film.pull_requests?.[0]?.number : setting('NUMBER'))

/** @returns {Promise<string>} why not, or nothing */
async function begin() {
  const may = await askNow(number, null)
  if (!may.go) return may.why

  const files = await all(`/pulls/${String(number)}/files`)
  const designs = designsIn(files)
  if (designs.length !== 1) return 'It changes no design, or more than one. Give each its own pull request.'
  const main = await must('GET', '/git/ref/heads/main')
  const { folders } = settings.remarks
  const isBackend = files.some(({ filename }) => folders.some((folder) => String(filename).startsWith(folder)))
  const { sha } = may.pull.head
  say({ go: 'yes', number: String(number), head: sha, main: main.object.sha, design: String(designs[0]) })
  if (isBackend) say({ backend: 'yes' })
  return ''
}

const why = await begin()
if (why !== '') say({ go: 'no' })
print(why === '' ? `Pull request ${String(number)} may be integrated.` : `Nothing is asked. ${why}`)
