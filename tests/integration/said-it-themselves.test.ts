import { cp, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { PersonId } from '@anvaya/shared'
import { describe, expect, it, vi } from 'vitest'
import { createFakeSignIn } from '../../api/src/integrations/fake'
import { leaveCircle, PASSWORD } from '../support/circles'
import { beforeAppaJoins, joinsAsAppa, linkToPlace, memberSeenBy, saysIsThem } from '../support/confirming'
import type { Before } from '../support/confirming'
import { letterWorld, seeLetter } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { migrate } from '../support/migrate'
import { must } from '../support/people'
import { inviteByName } from '../support/passkeys'
import { temporaryFolders } from '../support/temporary'
import { createWorld } from '../support/world'
import { accepts } from '../support/invitations'
import { atHome } from '../support/home'

vi.setConfig({ testTimeout: 30_000 })

/** Appa was in the circle twice by mistake, and is invited to the other place now. */
async function toAnotherPlace(world: LetterWorld, { arjun, circle }: Before): Promise<string> {
  const { rows } = await world.db.query<{ id: PersonId }>(
    `with twin as (insert into person (name, language) values ('Raman', 'ta-IN') returning id)
     insert into circle_member (circle_id, person_id, role) select $1, id, 'member' from twin returning person_id as id`,
    [circle.id],
  )
  return linkToPlace(arjun, circle, rows[0]?.id ?? '')
}

/** A yes was about whom he was taken for, so in another place he is only invited. A no is closed, and stays. */
describe.each([
  ['by name', (_world: LetterWorld, { arjun, circle }: Before) => inviteByName(arjun, circle, 'Raman'), 'yes'],
  ['to another place that was already there', toAnotherPlace, 'invited'],
])('Appa leaves, and Arjun invites him again %s', (_how, invites, yes) => {
  it.each([
    ['yes', true],
    ['no', false],
  ])('after Arjun had said %s himself', async (_said, isThem) => {
    const world = await letterWorld()
    const family = await beforeAppaJoins(world)
    const { arjun, circle, arjunsLetterId } = family
    const appa = await joinsAsAppa(world, family)
    must(await saysIsThem(arjun, circle, appa.id, isThem))
    must(await leaveCircle(appa.call, circle))
    must(await accepts(appa.call, await invites(world, family)))
    expect((await memberSeenBy(arjun, circle, appa.id))?.confirmed).toBe(isThem ? yes : 'no')
    expect((await seeLetter(appa.call, arjunsLetterId)).ok).toBe(isThem)
    expect(world.problems).toEqual([])
  })
})

const MIGRATIONS = fileURLToPath(new URL('../../db/migrations', import.meta.url))
/** The last change before anybody noted who had said it themselves. */
const LAST = '0019'
const newFolder = temporaryFolders()

it('a yes from before that was noted counts as only invited for whoever invited them, and as said for the others', async () => {
  const names = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).toSorted()
  const folder = await newFolder()
  for (const name of names.filter((one) => one.slice(0, 4) <= LAST)) {
    await cp(join(MIGRATIONS, name), join(folder, name))
  }
  const db = await migrate(folder)
  const signIn = createFakeSignIn()
  for (const name of ['Arjun', 'Meera', 'Raman', 'Lakshmi']) {
    const login = await signIn.signUp({ email: `${name.toLowerCase()}@example.com`, password: PASSWORD })
    await db.query(`insert into person (name, language, login_id) values ($1, 'en-IN', $2)`, [name, login?.loginId])
  }
  await db.exec(`
    insert into circle (name) values ('Raman family');
    insert into circle_member (circle_id, person_id, role) select circle.id, person.id, 'core' from circle, person;
    update circle_member set was_here_before = true, invited_by = (select id from person where name = 'Arjun')
     where person_id in (select id from person where name in ('Raman', 'Lakshmi'));
    insert into member_confirmation (circle_id, person_id, said_by, is_them)
      select circle.id, them.id, sayer.id, them.name = 'Raman' from circle, person them, person sayer
       where them.name in ('Raman', 'Lakshmi') and sayer.name in ('Arjun', 'Meera')`)
  for (const name of names.filter((one) => one.slice(0, 4) > LAST)) {
    await db.exec(await readFile(join(MIGRATIONS, name), 'utf8'))
  }

  const world = await createWorld({ db, signIn })
  const saidBy = async (email: string) => {
    const call = world.browser()
    must(await call('signIn', { email, password: PASSWORD }))
    const members = must(await atHome(call)).circles.flatMap((circle) => circle.members)
    return ['Raman', 'Lakshmi'].map((name) => members.find((one) => one.name === name)?.confirmed)
  }
  expect(await saidBy('meera@example.com')).toEqual(['yes', 'no'])
  expect(await saidBy('arjun@example.com')).toEqual(['invited', 'no'])
  await db.close()
})
