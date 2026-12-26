import { designsIn } from './designs.js'
import { all, print, say } from './github.js'
import { askNow } from './now.js'

// Runs before any code of the pull request is anywhere near.
const { standing, action, pull } = await askNow()

if (standing === 'owners') {
  const number = String(Number(pull.number))
  const designs = designsIn(await all(`/pulls/${number}/files`))
  const films = action === 'ready_for_review' ? 'no' : 'yes'
  say({ may: 'yes', designs: designs.join(' '), films, number, commit: String(pull.head.sha) })
  print(`For owners, and they asked. Designs: ${designs.join(', ') || 'none'}`)
} else if (standing === 'write') {
  say({ may: 'write', number: String(Number(pull.number)), commit: String(pull.head.sha) })
  print('Only owners can start this, and that is said in the comment.')
} else {
  say({ may: 'no' })
  print('This is only for pull requests of owners that nobody else has touched, so nothing was started.')
}
