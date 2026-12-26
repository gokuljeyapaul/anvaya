import { afterEach, beforeEach, expect, it } from 'vitest'
import type { SafetyThing } from '@anvaya/shared'
import { newPerson, PASSWORD, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { must } from '../support/people'
import { updateProfile } from '../support/circles'
import { decide, onlyCase, postOf, report, startAdmin, takeBackReport } from '../support/safety'
import { changePost, writes } from '../support/timelines'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'
import { endsAlone, stoppable } from './support/stopping'

/** SPEC 22.13, whoever comes first: a child case that is just being made is never missed by whoever opens. */
const database = realDatabase()
const MOST_STEPS = 80
let outside: Outside

beforeEach(() => {
  outside = createOutside(database())
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

interface Scene {
  arjun: Someone
  meera: Someone
  appa: Someone
  admin: Someone['call']
  post: string
}
async function scene(port: ReturnType<typeof stoppable>): Promise<Scene> {
  await database().pool.query(
    'truncate person, circle, admin_case, child_case, closed_file, media, event, guess cascade',
  )
  outside = createOutside({ port })
  const server = outside.startServer()
  const arjun = await newPerson(server, 'Arjun')
  const circle = must(await startAlone(arjun.call, 'Raman family'))
  const [meera, appa] = [await newPerson(server, 'Meera'), await newPerson(server, 'Raman')]
  for (const { id } of [meera, appa]) {
    await database().pool.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      circle.id,
      id,
    ])
  }
  const { id } = await newPerson(server, 'Lakshmi')
  const admin = outside.startServer({ admins: [id] }).browser()
  must(await admin('signIn', { email: 'lakshmi@example.com', password: PASSWORD }))
  must(await startAdmin(admin))
  const post = await writes(arjun.call, 'Bath day', [circle])
  await outside.settle()
  return { arjun, meera, appa, admin, post }
}

interface End {
  status: string
  waits: number
  name: string
}
interface Meeting {
  what: SafetyThing
  opens: () => Promise<{ ok: boolean }>
}
const nameOf = ({ id }: Someone) => ({ kind: 'person', id }) as SafetyThing
/** With Appa's report there are two of a name, and that makes a case of it. */
const OPENS: Record<string, (on: Scene) => Promise<Meeting>> = {
  'taking back a report of a name': async ({ arjun, meera }) => {
    const what = nameOf(arjun)
    const { id } = must(await report(meera.call, what))
    return { what, opens: () => takeBackReport(meera.call, id) }
  },
  'the look at a new name': async ({ arjun, meera }) => {
    const what = nameOf(arjun)
    must(await report(meera.call, what))
    const city = null
    return {
      what,
      opens: () => updateProfile(arjun.call, { name: 'Arjun R', language: 'en-IN', city, timeZone: null }),
    }
  },
  'the yes of an admin to older words': async ({ arjun, meera, appa, admin, post }) => {
    const what = postOf(post)
    must(await report(appa.call, what))
    must(await changePost(arjun.call, post, { text: 'Second words' }))
    await outside.settle()
    must(await report(meera.call, what, 'child_sexual'))
    const { id } = await onlyCase(admin)
    must(await changePost(arjun.call, post, { text: 'Third words' }))
    return { what, opens: () => decide(admin, id, 'open') }
  },
}

/** Null once whoever stops has ended first. */
async function meet(
  stopping: ReturnType<typeof stoppable>,
  { name, stops, after }: { name: string; stops: 'the report' | 'the other'; after: number },
) {
  const on = await scene(stopping)
  const meeting = await OPENS[name]?.(on)
  if (!meeting) throw new Error('Nothing opens it')
  const { what, opens } = meeting
  await outside.settle()
  const says = () => report(on.appa.call, what, 'child_sexual')
  const [one, other] = stops === 'the report' ? [says, opens] : [opens, says]
  const { at, goOn, ends } = await stopping.stop(one, { after, onlyHolding: true })
  if (at === null) {
    await ends
    return null
  }
  const comes = other()
  await endsAlone(database(), comes)
  goOn()
  const both = await Promise.all([ends, comes])
  await outside.settle()
  const { rows } = await database().pool.query<End>(
    `select status, (select name from person where id = $2) as name,
            (select count(*)::int from admin_case where thing_id = looked.thing_id and why = 'child'
                      and decision = 'waiting' and stands is distinct from 'open') as waits
       from safety_check looked where thing_id = $1`,
    [what.id, on.arjun.id],
  )
  const [end] = rows
  const isHeard = both[stops === 'the report' ? 0 : 1].ok
  return { at, both, end, isWrong: !isHeard || !end || isLeftOpen(what, end) }
}

it.each(Object.keys(OPENS).flatMap((name) => [[name, 'the report'] as const, [name, 'the other'] as const]))(
  '%s and a report about a child never leave it open while its case waits, whenever %s stops',
  async (name, stops) => {
    const stopping = stoppable(database().port)
    const wrong: unknown[] = []
    let [steps, waited] = [0, 0]
    for (let after = 1; after < MOST_STEPS; after += 1) {
      const met = await meet(stopping, { name, stops, after })
      if (!met) break
      steps += 1
      if (met.isWrong) wrong.push(met)
      waited += met.end?.waits ?? 0
    }
    // Whoever takes a report back before the second one comes is always in time, so that never makes a case.
    expect({
      wrong,
      hasRun: steps > 1 && (waited > 0 || stops !== 'the report'),
      isWhole: steps < MOST_STEPS - 1,
    }).toEqual({
      wrong: [],
      hasRun: true,
      isWhole: true,
    })
  },
  400_000,
)

/** Said by one person about a name that is open again or new, it is no case. */
const isLeftOpen = ({ kind }: SafetyThing, { waits, status, name }: End) =>
  waits > 0 && (status === 'fine' || (kind === 'person' && name !== '?'))
