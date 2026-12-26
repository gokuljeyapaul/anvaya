import { designsIn } from './designs.js'
import { all, ask, event, print, say, setting } from './github.js'
import { areOwners, isAskedFor, peopleIn } from './who-may.js'

/** What GitHub told this run, or the same about the pull request that somebody named by hand. */
async function whatIsAsked() {
  const told = event()
  if (told.pull_request) return told
  const number = setting('NUMBER')
  if (!/^\d{1,9}$/.test(number)) return {}
  const { status, body } = await ask('GET', `/pulls/${number}`)
  return status === 200 && body?.state === 'open' ? { action: 'by_hand', pull_request: body, sender: told.sender } : {}
}

// Runs before any code of the pull request is anywhere near.
const asked = await whatIsAsked()
const people = peopleIn(asked, [setting('GITHUB_ACTOR'), setting('GITHUB_TRIGGERING_ACTOR')])
const may =
  isAskedFor(asked, setting('GITHUB_REPOSITORY')) &&
  (await areOwners(people, (login) => ask('GET', `/collaborators/${encodeURIComponent(login)}/permission`)))

if (may) {
  const { number, head } = asked.pull_request
  const designs = designsIn(await all(`/pulls/${Number(number)}/files`))
  const films = asked.action === 'ready_for_review' ? 'no' : 'yes'
  say({ may: 'yes', designs: designs.join(' '), films, number: String(Number(number)), commit: String(head.sha) })
  print(`For owners, and they asked. Designs: ${designs.join(', ') || 'none'}`)
} else {
  say({ may: 'no' })
  print('This is only for pull requests of owners that nobody else has touched, so nothing was started.')
}
