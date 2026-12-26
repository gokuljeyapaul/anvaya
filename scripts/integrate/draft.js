import { ask, askGraphQl, print, pullNumber, say } from './github.js'
import { standingStill } from './now.js'

const TO_DRAFT = `mutation ($id: ID!) {
  convertPullRequestToDraft(input: { pullRequestId: $id }) { pullRequest { isDraft } }
}`

/** `was`, `made`, or `no` when GitHub doesn't let us. Then the comment asks for it. */
async function makeDraft() {
  if ((await standingStill()) !== 'owners') return 'no'
  // What GitHub told the run may be old by now.
  const { body: pull } = await ask('GET', `/pulls/${pullNumber()}`)
  if (pull?.draft === true) return 'was'
  if (typeof pull?.node_id !== 'string') return 'no'
  const { body } = await askGraphQl(TO_DRAFT, { id: pull.node_id })
  return body?.data?.convertPullRequestToDraft?.pullRequest?.isDraft === true ? 'made' : 'no'
}

const draft = await makeDraft().catch(() => 'no')
say({ draft })
print({ was: 'It is a draft.', made: 'It is a draft now.' }[draft] ?? 'GitHub didn’t make it a draft.')
