import { designsIn } from './designs.js'
import { all, ask, event, print, say, setting } from './github.js'
import { areOwners, isAskedFor, peopleIn } from './who-may.js'

// Runs before any code of the pull request is anywhere near.
const told = event()
const people = peopleIn(told, [setting('GITHUB_ACTOR'), setting('GITHUB_TRIGGERING_ACTOR')])
const may =
  isAskedFor(told, setting('GITHUB_REPOSITORY')) &&
  (await areOwners(people, (login) => ask('GET', `/collaborators/${encodeURIComponent(login)}/permission`)))

if (may) {
  const designs = designsIn(await all(`/pulls/${Number(told.pull_request.number)}/files`))
  say({ may: 'yes', designs: designs.join(' '), films: told.action === 'ready_for_review' ? 'no' : 'yes' })
  print(`For owners, and they asked. Designs: ${designs.join(', ') || 'none'}`)
} else {
  say({ may: 'no' })
  print('This is only for pull requests of owners that nobody else has touched, so nothing was started.')
}
