import { beforeAll, expect, it } from 'vitest'
import { must } from '../support/people'
import { dispute, mark, postOf } from '../support/safety'
import { createPost, writes } from '../support/timelines'
import { arjunAndPaati, fitsLargeLetters, signsInWith } from './support/family'
import { playsWithTwoPhones } from './support/two-phones'

const LAKSHMI = { name: 'Lakshmi', email: 'lakshmi@example.com', password: 'jasmine-1996', language: 'en-IN' } as const
const played = playsWithTwoPhones('admin-closes', { admin: LAKSHMI })
let family: Awaited<ReturnType<typeof arjunAndPaati>>
beforeAll(async () => {
  family = await arjunAndPaati(played())
}, 90_000)

const ALL = 'document.body.innerText'
const chooses = (reason: string) => `document.querySelector('[data-step="admin.reason"][value="${reason}"]').click()`

it('Paati can say that a name is wrong, of somebody and of a circle', async () => {
  const { origin, other: paati, told } = played()
  await paati.open(`${origin}/me/blocked`)
  await paati.taps('blocking.who')
  await paati.taps('report.person')
  await paati.sees('report.kind')
  expect(await paati.tab.run(ALL)).toContain('A name or a picture of somebody')
  await told('Kamala', 'says that a name is wrong')
  await fitsLargeLetters(paati)
  await paati.open(`${origin}/circles/${family.circle.id}`)
  await paati.taps('report.circle')
  await paati.sees('report.kind')
  expect(await paati.tab.run(ALL)).toContain('The name of a circle')
}, 90_000)

it('an admin closes an account and a circle, opens them again, and takes an order', async () => {
  const { origin, arjun, other, told } = played()
  const text = `The jackfruit war ${mark('threats', 0.5)}`
  const { id } = must(
    await createPost(family.call, { text, mediaIds: [], happened: null, circleIds: [family.circle.id] }),
  )
  must(await dispute(family.call, postOf(id)))
  const ordered = await writes(family.call, 'Mangoes on the roof', [family.circle])
  await other.tab.ask('Network.clearBrowserCookies')
  await signsInWith(other, origin, LAKSHMI.email, LAKSHMI.password)
  await other.open(`${origin}/admin`)
  await other.types('admin.password', LAKSHMI.password)
  await other.taps('admin.enter')
  await other.taps('admin.case')

  // Nothing happens before it was said what it does.
  await other.taps('admin.close-account')
  expect(await other.says('admin.sure')).toContain('on any phone')
  await told('Kamala', 'reads what closing an account does')
  await fitsLargeLetters(other)
  await other.taps('admin.close-no')
  await other.sees('admin.close-account')
  must(await family.call('seePosts', {}))
  await other.taps('admin.reasons')
  await other.tab.run(chooses('does_harm'))
  await told('Kamala', 'chooses a reason')
  await other.taps('admin.close-account')
  await other.taps('admin.close-yes')
  expect(await other.says('admin.account-closed')).toContain('Closed for now')
  await told('Kamala', 'has closed an account for now')
  await fitsLargeLetters(other)
  await arjun.open(`${origin}/`)
  await arjun.sees('sign-in.email')
  await other.taps('admin.for-good')
  expect(await other.says('admin.sure')).toContain('nobody can ever open it again')
  await told('Kamala', 'reads what for good means')
  await fitsLargeLetters(other)
  await other.taps('admin.close-yes')
  await expect.poll(() => other.says('admin.account-closed'), { timeout: 10_000 }).toContain('the other has to ask too')
  await other.taps('admin.open-again')
  await other.sees('admin.close-account')
  await arjun.open(`${origin}/me`)
  await arjun.open(`${origin}/`)
  await arjun.sees('home.ask')

  await other.taps('admin.close-circle')
  expect(await other.says('admin.sure')).toContain('did nothing wrong')
  await other.taps('admin.close-yes')
  await other.sees('admin.circle-closed')
  expect(await other.tab.run('document.querySelector("[aria-pressed=true]")')).toBeNull()
  await other.taps('admin.open-again')
  await other.sees('admin.close-circle')

  await other.taps('admin.back')
  await other.taps('admin.order')
  await other.types('admin.address', 'mangoes')
  await other.taps('admin.order-go')
  await other.sees('admin.trouble')
  await told('Kamala', 'has to give an address')
  await fitsLargeLetters(other)
  await other.types('admin.address', `${origin}/posts/${ordered}`)
  await other.taps('admin.order-go')
  expect(await other.says('admin.sure')).toContain('Something that was shared')
  await told('Kamala', 'reads what taking an order does')
  await fitsLargeLetters(other)
  await other.taps('admin.order-yes')
  await other.sees('admin.done')
  expect(await other.tab.run(ALL)).toContain('It is closed for everybody now')

  await other.taps('admin.back')
  await other.taps('admin.records')
  await other.sees('admin.record')
  const records = await other.tab.run(ALL)
  for (const line of ['Took an order', 'Opened again', 'Asked to close for good', 'It does harm', 'Came in'])
    expect(records).toContain(line)
  expect(records).not.toMatch(/Arjun|Kamala|jackfruit|Mangoes/)
  await told('Kamala', 'reads what both of them did')
  await fitsLargeLetters(other)
  await other.taps('admin.record-case')
  await other.sees('admin.look')
}, 240_000)
