import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { leaveCircle, newPerson, PASSWORD, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { sends } from '../support/media'
import { must } from '../support/people'
import { badPicture, NOT_FOUND, postOf, report } from '../support/safety'
import { seePost, sharePost, writes } from '../support/timelines'
import type { World } from '../support/world'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'
import { endsAlone, stoppable } from './support/stopping'

const database = realDatabase()
const MOST_STEPS = 60
let outside: Outside
let server: Server
let port: ReturnType<typeof stoppable>

beforeAll(() => {
  port = stoppable(database().port)
})
beforeEach(() => {
  outside = createOutside({ port })
  server = outside.startServer({ newAccountsDailyMax: 10_000 })
})
afterEach(() => outside.settle())

let accounts = 0
const somebody = (name: string) => {
  accounts += 1
  return newPerson(server, `${name}${String(accounts)}`)
}
const joins = (circle: { id: string }, { id }: Someone) =>
  database().pool.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
    circle.id,
    id,
  ])
/** Only what `sends` needs of a world. */
const files = () => ({ upload: outside.files.receive, settle: outside.settle }) as unknown as World
const sendsPicture = ({ call }: Someone, seen: string) =>
  sends(files(), call, badPicture(seen), { contentType: 'image/jpeg' })

it('two who report one thing, while the first has left and closes the account, never wait for each other', async () => {
  const stuck: string[] = []
  for (let after = 1; after < MOST_STEPS; after += 1) {
    const [arjun, meera, appa] = [await somebody('Arjun'), await somebody('Meera'), await somebody('Raman')]
    const circle = must(await startAlone(arjun.call, 'Raman family'))
    for (const one of [meera, appa]) await joins(circle, one)
    const pictures = [
      await sendsPicture(arjun, `one ${String(after)}`),
      await sendsPicture(arjun, `two ${String(after)}`),
    ]
    const { rows } = await database().pool.query<{ id: string }>(
      'select id from media where id = any($1::uuid[]) order by path desc',
      [pictures],
    )
    const id = await writes(arjun.call, 'Look', [circle], { mediaIds: rows.map((row) => row.id) })
    await outside.settle()
    must(await report(appa.call, postOf(id), 'other'))
    must(await report(meera.call, postOf(id), 'child_sexual'))
    must(await leaveCircle(meera.call, circle))
    await outside.settle()
    const { at, goOn, ends } = await port.stop(() => report(appa.call, postOf(id), 'child_sexual'), {
      after,
      onlyHolding: true,
    })
    if (at === null) {
      must(await ends)
      break
    }
    const closes = closeAccount(meera.call, { password: PASSWORD })
    await endsAlone(database(), closes)
    goOn()
    const both = await Promise.all([ends, closes])
    await outside.settle()
    if (both.some(({ ok }) => !ok)) stuck.push(at.replaceAll(/\s+/g, ' ').trim().slice(0, 90))
  }
  expect(stuck).toEqual([])
}, 240_000)

it('a copy that comes to the circle at the moment of the report is closed there too', async () => {
  const open: string[] = []
  for (let after = 1; after < MOST_STEPS; after += 1) {
    const [arjun, meera, appa, kavya] = [
      await somebody('Arjun'),
      await somebody('Meera'),
      await somebody('Raman'),
      await somebody('Kavya'),
    ]
    const circle = must(await startAlone(arjun.call, 'Raman family'))
    const choir = must(await startAlone(kavya.call, 'Choir'))
    for (const one of [meera, appa, kavya]) await joins(circle, one)
    const seen = `flowers ${String(after)}`
    const ours = await writes(arjun.call, 'Look', [circle], { mediaIds: [await sendsPicture(arjun, seen)] })
    const theirs = await writes(kavya.call, 'Morning', [choir], { mediaIds: [await sendsPicture(kavya, seen)] })
    await outside.settle()
    const { at, goOn, ends } = await port.stop(() => sharePost(kavya.call, theirs, circle), {
      after,
      onlyHolding: false,
    })
    if (at === null) {
      must(await ends)
      break
    }
    const reports = report(meera.call, postOf(ours), 'child_sexual')
    const isAlone = await endsAlone(database(), reports)
    // What follows from the report is done, unless that has to wait as well.
    if (isAlone) await Promise.race([server.settle(), new Promise((resolve) => setTimeout(resolve, 300))])
    goOn()
    must(await ends)
    must(await reports)
    await outside.settle()
    await server.tick()
    await outside.settle()
    expect(await seePost(appa.call, ours)).toEqual(NOT_FOUND)
    if ((await seePost(appa.call, theirs)).ok) open.push(at.replaceAll(/\s+/g, ' ').trim().slice(0, 90))
  }
  expect(open).toEqual([])
}, 240_000)
