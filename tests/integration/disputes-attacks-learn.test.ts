import { beforeEach, expect, it, vi } from 'vitest'
import { newPerson, PASSWORD, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { must } from '../support/people'
import {
  admin,
  casesOf,
  decide,
  dispute,
  disputedPost,
  DOUBTFUL,
  heldPost,
  lookAt,
  NOT_FOUND,
  onlyCase,
  picturePost,
  postOf,
  report,
  safeFamily,
  seeCase,
  seeRecords,
  shutDown,
  startAdmin,
  takeBackReport,
  twoAdmins,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { deletePost, seePost, writes } from '../support/timelines'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: SafeFamily
beforeEach(async () => {
  family = await safeFamily()
})

/** Arjun and somebody from outside run Anvaya. */
async function arjunIsOne(): Promise<Someone> {
  const { world, arjun } = family
  const { second } = await twoAdmins(world)
  world.change({ admins: [arjun.id, second.id] })
  must(await startAdmin(arjun.call))
  return second
}

it('an admin who deletes a post of their own does not learn from the records that somebody had reported it', async () => {
  const { world, arjun, meera } = family
  const second = await arjunIsOne()
  const { postId } = await picturePost(family, 'the sea')
  must(await report(meera.call, postOf(postId), 'intimate'))
  await world.settle()
  const { id } = await onlyCase(second.call)
  must(await lookAt(second.call, id))
  must(await decide(second.call, id, 'open'))
  const lines = async () => must(await seeRecords(arjun.call)).items.map(({ did, by }) => [did, by === second.id])
  const before = await lines()
  must(await deletePost(arjun.call, postId))
  expect(await lines()).toEqual(before)
})

it('an admin who reported it and took that back before there was a case decides nothing about it', async () => {
  const { world, appa, meera } = family
  const { postId } = await picturePost(family, 'the sea')
  const mine = must(await report(meera.call, postOf(postId), 'violence'))
  must(await takeBackReport(meera.call, mine.id))
  must(await report(appa.call, postOf(postId), 'intimate'))
  await world.settle()
  world.change({ admins: [meera.id] })
  must(await startAdmin(meera.call))
  const { id } = await onlyCase(meera.call)
  expect(await decide(meera.call, id, 'open')).toMatchObject({ error: 'not_yours_to_decide' })
})

it('an admin who reports what the other let through cannot take that back and then close it alone', async () => {
  const { world, meera, appa } = family
  const { second } = await twoAdmins(world)
  world.change({ admins: [meera.id, second.id] })
  must(await startAdmin(meera.call))
  const post = await disputedPost(family)
  const { id } = await onlyCase(second.call)
  must(await decide(second.call, id, 'open'))
  const mine = must(await report(meera.call, postOf(post), 'violence'))
  expect(await decide(meera.call, id, 'closed')).toMatchObject({ error: 'not_yours_to_decide' })
  must(await takeBackReport(meera.call, mine.id))
  const closes = await decide(meera.call, id, 'closed')
  expect({ closes, seen: (await seePost(appa.call, post)).ok }).toMatchObject({
    closes: { error: 'not_yours_to_decide' },
    seen: true,
  })
})

it('an admin reads the question that is disputed, and not also what the family calls whoever was asked', async () => {
  const { world, arjun, meera, circle } = family
  const { call } = await admin(world)
  await world.db.query('insert into call_name (circle_id, caller_id, person_id, name) values ($1, $2, $3, $4)', [
    circle.id,
    arjun.id,
    meera.id,
    'Meera Chitti',
  ])
  const text = `Where did you hide it? ${DOUBTFUL}`
  const { thread } = must(
    await arjun.call('ask', {
      circleId: circle.id,
      tellerId: meera.id,
      question: { kind: 'text', text },
      withoutJoining: false,
    }),
  )
  await world.settle()
  const { turns } = must(await arjun.call('seeThread', { threadId: thread.id }))
  must(await dispute(arjun.call, { kind: 'turn', id: turns[0]?.id ?? '' }))
  expect(must(await lookAt(call, (await onlyCase(call)).id)).words).toBe(text)
})

it.each(['the database', 'the sign-in service'])(
  'a stranger cannot tell the addresses of the admins from others while %s is down',
  async (what) => {
    const { world, arjun } = family
    await admin(world)
    const cookie = world.cookieOf(arjun.call)
    const down = () => Promise.reject(new Error('down'))
    if (what === 'the database') world.beforeQuery = down
    else {
      world.signIn.loginFor = down
      world.restart()
    }
    const at = async (path: string) => {
      const answer = await world.send('GET', path, { cookie })
      return [answer.status, await answer.text()]
    }
    expect(await at('/admin/cases')).toEqual(await at('/nowhere'))
  },
)

it('a session that has ended, a guessed cookie or odd spellings show nothing (held)', async () => {
  const { world, arjun } = family
  await admin(world)
  const all = world.cookiesOf(arjun.call)
  must(await arjun.call('signOut', {}))
  const at = async (method: string, path: string, cookie: string) => {
    const answer = await world.send(method, path, { cookie })
    return [answer.status, [...answer.headers], await answer.text()]
  }
  const cookies = [all, '__Host-session=guessed', '__Host-admin=guessed; __Host-session=guessed']
  for (const method of ['GET', 'HEAD', 'OPTIONS', 'DELETE', 'PUT']) {
    for (const cookie of cookies) {
      const nowhere = await at(method, '/nowhere', cookie)
      for (const path of ['/admin', '/admin/', '/%61dmin/cases', '/admin/cases/', '/admin//cases', '/ADMIN/cases'])
        expect([method, path, await at(method, path, cookie)]).toEqual([method, path, nowhere])
    }
  }
})

it('an admin learns no name, id or email from any answer about an ordinary case (held)', async () => {
  const { world, arjun, meera, appa, circle } = family
  const { call } = await admin(world)
  const { postId } = await picturePost(family, 'the sea')
  must(await report(meera.call, postOf(postId), 'intimate'))
  must(await dispute(arjun.call, postOf(postId)))
  const { id } = await onlyCase(call)
  const answers = [
    await seeCase(call, id),
    await lookAt(call, id),
    await decide(call, id, 'closed'),
    await shutDown(call, id, 'account', 'now'),
    await seeRecords(call),
    world.email.sent,
  ]
  const people = [arjun.id, meera.id, appa.id, 'arjun@', 'meera@', 'raman@', 'Arjun', 'Meera', 'Raman']
  for (const secret of [...people, circle.id, postId]) expect(JSON.stringify(answers)).not.toContain(secret)
  expect(JSON.stringify(world.problems)).toBe('[]')
})

it('a second account of an admin is somebody else: nothing stops them deciding about it (known limit)', async () => {
  const { world, arjun } = family
  const lakshmi = await admin(world)
  const other = await newPerson(world, 'Padma')
  const home = must(await startAlone(other.call, 'Home'))
  await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
    home.id,
    arjun.id,
  ])
  const post = await writes(other.call, `Mine ${DOUBTFUL}`, [home])
  await world.settle()
  must(await dispute(other.call, postOf(post)))
  must(await decide(lakshmi.call, (await onlyCase(lakshmi.call)).id, 'open'))
  must(await seePost(arjun.call, post))
})

it('fifty disputes in a day do not push a child case out of the first page', async () => {
  const { world, arjun, meera } = family
  const { call } = await admin(world)
  const { postId } = await picturePost(family, 'Mangoes')
  must(await report(meera.call, postOf(postId), 'child_sexual'))
  let taken = 0
  for (let one = 0; one < 50; one++) {
    const id = await heldPost(family, `${String(one)} ${DOUBTFUL}`)
    if ((await dispute(arjun.call, postOf(id))).ok) taken += 1
  }
  const shown = (await casesOf(call)).map(({ why }) => why)
  expect({ taken, isChildThere: shown.includes('child') }).toMatchObject({ isChildThere: true })
})

it('being signed in proves nothing, and nor does the cookie without the setting (held)', async () => {
  const { world, arjun, meera } = family
  const { call, id } = await admin(world)
  for (const admins of [[], [meera.id]]) {
    world.change({ admins })
    expect((await world.send('GET', '/admin/cases', { cookie: world.cookiesOf(call) })).status).toBe(404)
  }
  world.change({ admins: [id, arjun.id] })
  expect((await world.send('GET', '/admin/cases', { cookie: world.cookiesOf(arjun.call) })).status).toBe(404)
  expect((await startAdmin(arjun.call, `${PASSWORD}!`)).ok).toBe(false)
  expect((await casesOf(call)).length).toBe(0)
  expect(await seeCase(arjun.call, crypto.randomUUID())).toEqual(NOT_FOUND)
})
