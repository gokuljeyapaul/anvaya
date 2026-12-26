import type { AdminCase } from '@anvaya/shared'
import { expect } from 'vitest'
import { mark } from '../support/safety'
import { posts, theRamans } from './support/doings'
import { journey } from './support/journey'
import type { Journey } from './support/journey'
import type { Person } from './support/person'

async function theAdmins({ arrives, place }: Journey): Promise<[Person, Person]> {
  const both: [Person, Person] = [await arrives('Lakshmi'), await arrives('Kamala')]
  place.planted.makesAdmins(both.map(({ id }) => id))
  for (const one of both) await one.does('startAdmin', { proof: await one.proves('close_account') })
  return both
}

async function onlyCase(admin: Person): Promise<AdminCase> {
  const [only, ...others] = (await admin.does('seeCases')).items
  if (!only || others.length > 0) throw new Error('Exactly one case should wait')
  return only
}

journey(
  'Arjun disputes what was held, and an admin lets it through',
  { rules: ['22.1', '22.2', '22.3', '22.11'], needs: ['planted', 'rehearsal'] },
  async (all) => {
    const { say, onlyTheseSee } = all
    const { arjun, meera, ravi, circle } = await theRamans(all)
    const [lakshmi, kamala] = await theAdmins(all)
    const post = await posts(arjun, `The jackfruit war ${mark('violence', 0.97)}`, [circle])
    await onlyTheseSee({ kind: 'post', id: post.id }, [arjun])
    const what = { kind: 'post', id: post.id } as const

    say('He says that this was wrong. Nobody else can say so for him.')
    await meera.cannot('dispute', { what, letsAnAdminSeeIt: true })
    await arjun.does('dispute', { what, letsAnAdminSeeIt: true })
    expect((await arjun.does('seePost', { postId: post.id })).check).toMatchObject({ status: 'disputed' })

    say('An admin sees the one thing, and nothing of whose it is. For the family there is no such place.')
    const { id: caseId } = await onlyCase(lakshmi)
    const { version } = await lakshmi.does('seeCase', { caseId })
    const shown = JSON.stringify(await lakshmi.does('lookAtCase', { caseId }))
    expect(shown).toContain('The jackfruit war')
    for (const secret of [arjun.id, arjun.name, circle.name]) expect(shown).not.toContain(secret)
    await lakshmi.cannot('askWhoItIs', { caseId, because: 'court_order' })
    await arjun.cannot('startAdmin', { proof: await arjun.proves('close_account') })
    await arjun.cannot('seeCases', {})
    for (const name of ['seeCase', 'lookAtCase'] as const) await arjun.cannot(name, { caseId })
    await arjun.cannot('decideCase', { caseId, decision: 'open', version })

    say('She lets it through. The family reads it, and the other admin reads that she did.')
    await lakshmi.does('decideCase', { caseId, decision: 'open', version })
    await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera, ravi])
    const { items } = await kamala.does('seeRecords')
    expect(items.map(({ did, by }) => [did, by])).toContainEqual(['let_through', lakshmi.id])
    await arjun.cannot('seeRecords', {})

    say('She stops being an admin, and is Lakshmi with her own family again.')
    await arjun.cannot('endAdmin', {})
    await lakshmi.does('endAdmin')
    await lakshmi.cannot('seeCases', {})
    await lakshmi.does('seeProfile')
  },
)

journey('The authorities order something closed', { rules: ['22.7', '22.10'], needs: ['planted'] }, async (all) => {
  const { say, onlyTheseSee } = all
  const { arjun, meera, ravi, nila, circle } = await theRamans(all)
  const [lakshmi, kamala] = await theAdmins(all)
  const post = await posts(arjun, 'Something a court has forbidden', [circle])
  const order = { kind: 'post', id: post.id } as const

  say('An admin closes it at once. Nobody else could.')
  await nila.cannot('takeOrder', { order })
  const { id: caseId, version } = await lakshmi.does('takeOrder', { order })
  await onlyTheseSee({ kind: 'post', id: post.id }, [arjun])

  say('The court asks whose it is. That needs a reason, and it is written down.')
  await arjun.cannot('askWhoItIs', { caseId, because: 'court_order' })
  const { people } = await lakshmi.does('askWhoItIs', { caseId, because: 'court_order' })
  expect(people).toMatchObject([{ as: 'Person A', personId: arjun.id }])

  say('She closes his account for now. He can’t come in, and the family still can.')
  const his = { caseId, of: 'account' } as const
  await meera.cannot('shutDown', { ...his, for: 'now' })
  await lakshmi.does('shutDown', { ...his, for: 'now' })
  await arjun.cannot('seeProfile', {}, 'sign_in_required')
  await meera.does('seeCircle', { circleId: circle.id })

  say('It was a mistake. The other admin undoes it, lets the post through, and all is as before.')
  await meera.cannot('openAgain', his)
  await kamala.does('openAgain', his)
  await kamala.does('decideCase', { caseId, decision: 'open', version })
  if (arjun.login) await arjun.does('signIn', arjun.login)
  await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera, ravi])
})
