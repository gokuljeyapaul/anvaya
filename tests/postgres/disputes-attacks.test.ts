import { beforeEach, expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { invitationFor, invite, newPerson, PASSWORD, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { accepts } from '../support/invitations'
import { must } from '../support/people'
import { decide, disputedPost, dispute, onlyCase, postOf, shutDown, startAdmin, takeOrder } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { deletePost } from '../support/timelines'
import type { World } from '../support/world'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'
import { endsAlone, stoppable } from './support/stopping'

const database = realDatabase()
const MOST_STEPS = 80
let outside: Outside

const empty = () =>
  database().pool.query('truncate person, circle, admin_case, child_case, closed_file, media, event, guess cascade')
beforeEach(empty)

const linesOfAdmins = async () => (await database().pool.query('select 1 from admin_record')).rows.length

type Scene = Awaited<ReturnType<typeof scene>>
async function scene(port: ReturnType<typeof stoppable>) {
  await empty()
  outside = createOutside({ port })
  const server = outside.startServer()
  const arjun = await newPerson(server, 'Arjun')
  const circle = must(await startAlone(arjun.call, 'Raman family'))
  const world = {
    ...server,
    email: outside.email,
    upload: outside.files.receive,
    settle: outside.settle,
  } as unknown as World
  must(await invite(arjun.call, circle, 'Ravi'))
  await outside.settle()
  const ravi = { call: server.browser(), token: await invitationFor(world, 'Ravi') }
  const kiran = await newPerson(server, 'Ravi')
  const post = await disputedPost({ world: server, arjun, circle } as unknown as SafeFamily)
  const named = [await newPerson(server, 'Lakshmi'), await newPerson(server, 'Kamala')]
  const admins = named.map(({ id }) => id)
  const calls: Someone['call'][] = []
  for (const name of ['lakshmi', 'kamala']) {
    const call = outside.startServer({ admins }).browser()
    must(await call('signIn', { email: `${name}@example.com`, password: PASSWORD }))
    must(await startAdmin(call))
    calls.push(call)
  }
  const [first, second] = calls as [Someone['call'], Someone['call']]
  await outside.settle()
  return { arjun, circle, post, ravi, kiran, first, second, caseId: (await onlyCase(first)).id }
}

type Do = (one: Scene) => Promise<Result<unknown>>
const WORKS: Record<string, Do> = {
  'lets it through': ({ first, caseId }) => decide(first, caseId, 'open'),
  'keeps it closed': ({ second, caseId }) => decide(second, caseId, 'closed'),
  'takes an order': ({ first, post }) => takeOrder(first, postOf(post)),
  'closes the account': ({ first, caseId }) => shutDown(first, caseId, 'account', 'now'),
  'closes the circle': ({ first, caseId }) => shutDown(first, caseId, 'circle', 'now'),
  'the author disputes': ({ arjun, post }) => dispute(arjun.call, postOf(post)),
  'the author deletes it': ({ arjun, post }) => deletePost(arjun.call, post),
  'the author closes their account': ({ arjun }) => closeAccount(arjun.call, { password: PASSWORD }),
  'the author closes the circle': ({ arjun, circle }) =>
    closeCircle(arjun.call, circle, 'Raman family', { password: PASSWORD }),
  'somebody comes into the circle': ({ kiran, ravi }) => accepts(kiran.call, ravi.token),
}

async function whatIsWrong(answers: Result<unknown>[], names: string[], lines: number): Promise<string[]> {
  const { rows } = await database().pool.query(
    'select 1 from circle join circle_member on circle_id = circle.id where shut_at is not null and removed_at is null',
  )
  const decided = names.filter((name) => !name.includes('author') && !name.includes('somebody'))
  return [
    ...answers.flatMap((answer) => (!answer.ok && answer.error === 'internal' ? ['internal'] : [])),
    ...outside.problems.map(String),
    ...(rows.length > 0 ? ['somebody is in a closed circle'] : []),
    ...(lines === decided.length ? [] : [`${String(lines)} lines for ${decided.join()}`]),
  ]
}

const PAIRS: [string, string, number][] = [
  ['lets it through', 'the author deletes it', 1],
  ['lets it through', 'the author closes their account', 1],
  ['lets it through', 'takes an order', 1],
  ['takes an order', 'the author closes their account', 1],
  ['takes an order', 'keeps it closed', 1],
  ['closes the account', 'the author closes their account', 1],
  ['closes the circle', 'the author closes the circle', 1],
  ['closes the circle', 'somebody comes into the circle', 1],
  ['somebody comes into the circle', 'closes the circle', 1],
  ['the author closes their account', 'closes the circle', 4],
  ['the author closes their account', 'lets it through', 4],
  ['the author closes the circle', 'takes an order', 3],
]

it.each(PAIRS)(
  '%s, and at any moment of that %s: nothing breaks, and what is closed is closed (held)',
  async (one, other, every) => {
    const stopping = stoppable(database().port)
    const wrong: string[] = []
    let steps = 0
    for (let after = 1; after < MOST_STEPS; after += every) {
      const now = await scene(stopping)
      const [begin, meanwhile] = [WORKS[one], WORKS[other]]
      if (!begin || !meanwhile) throw new Error('No such work')
      const before = await linesOfAdmins()
      const { at, goOn, ends } = await stopping.stop(() => begin(now), { after, onlyHolding: true })
      if (at === null) {
        must(await ends)
        await outside.settle()
        break
      }
      steps += 1
      const comes = meanwhile(now)
      await endsAlone(database(), comes)
      goOn()
      const answers = await Promise.all([ends, comes])
      await outside.settle()
      const lines = (await linesOfAdmins()) - before
      const where = at.replaceAll(/\s+/g, ' ').trim().slice(0, 90)
      const names = [one, other].filter((_name, place) => answers[place]?.ok)
      for (const problem of await whatIsWrong(answers, names, lines)) wrong.push(`${where}: ${problem}`)
    }
    expect({ wrong, hasRun: steps > 1 }).toEqual({ wrong: [], hasRun: true })
  },
  280_000,
)
