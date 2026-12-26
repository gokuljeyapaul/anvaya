import { beforeAll, expect, it } from 'vitest'
import { must } from '../support/people'
import { dispute, mark, postOf } from '../support/safety'
import { createPost } from '../support/timelines'
import { arjunAndPaati, fitsLargeLetters, signsInWith } from './support/family'
import { playsWithTwoPhones } from './support/two-phones'

const LAKSHMI = { name: 'Lakshmi', email: 'lakshmi@example.com', password: 'jasmine-1996', language: 'en-IN' } as const
const played = playsWithTwoPhones('admin', { admin: LAKSHMI })
let family: Awaited<ReturnType<typeof arjunAndPaati>>
beforeAll(async () => {
  family = await arjunAndPaati(played())
}, 90_000)

const isGone = 'document.body.innerText.includes("isn\'t open to you")'
/** All that a page shows, and what the browser says of it. */
const PAGE = `({ title: document.title, html: document.querySelector('#root, body').innerHTML })`

async function asksForALook(words: string, sure = 0.5): Promise<string> {
  const { id } = must(
    await createPost(family.call, {
      ...{ text: `${words} ${mark('threats', sure)}`, mediaIds: [], happened: null },
      circleIds: [family.circle.id],
    }),
  )
  must(await dispute(family.call, postOf(id)))
  return id
}

it('an admin sees nothing before a tap, decides, and whoever asked hears it', async () => {
  const { origin, arjun, other, told } = played()
  // Paati is no admin: for her this is an address like any that isn't there.
  await other.open(`${origin}/nowhere`)
  await expect.poll(() => other.tab.run(isGone), { timeout: 10_000 }).toBe(true)
  const nowhere = await other.tab.run(PAGE)
  await other.open(`${origin}/admin`)
  await expect.poll(() => other.tab.run(isGone), { timeout: 10_000 }).toBe(true)
  await new Promise((resolve) => setTimeout(resolve, 1500))
  expect(await other.tab.run(PAGE)).toEqual(nowhere)
  await told('Kamala', 'finds nothing at the address of the admins')

  const no = await asksForALook('The jackfruit war')
  const yes = await asksForALook('Aunty will eat you up')
  await other.tab.ask('Network.clearBrowserCookies')
  await other.open(`${origin}/admin`)
  await expect.poll(() => other.tab.run(isGone), { timeout: 10_000 }).toBe(true)
  await signsInWith(other, origin, LAKSHMI.email, LAKSHMI.password)
  await other.open(`${origin}/admin`)
  await other.sees('admin.password')
  await told('Kamala', 'proves once more who they are')
  await other.types('admin.password', LAKSHMI.password)
  await other.taps('admin.enter')
  await other.sees('admin.case')
  expect(await other.tab.run('document.body.innerText')).not.toContain('jackfruit')
  await told('Kamala', 'sees what waits')
  await fitsLargeLetters(other)

  // The last one first.
  await other.taps('admin.case')
  await other.sees('admin.look')
  expect(await other.tab.run('document.body.innerText')).not.toMatch(/eat you up|Arjun/)
  expect(await other.isThere('admin.open')).toBe(false)
  await told('Kamala', 'opens one, and nothing of it is in sight')
  await fitsLargeLetters(other)
  await other.taps('admin.look')
  expect(await other.says('admin.evidence')).toContain('eat you up')
  await told('Kamala', 'has looked at it')
  await fitsLargeLetters(other)
  await other.taps('admin.open')
  await other.sees('admin.done')
  await told('Kamala', 'has let it be seen')
  await other.taps('admin.case')
  await other.taps('admin.look')
  await other.sees('admin.evidence')
  await other.taps('admin.closed')
  await expect.poll(() => other.isThere('admin.case'), { timeout: 10_000 }).toBe(false)
  const kept = await other.tab.run('JSON.stringify([location.href, { ...localStorage }, { ...sessionStorage }])')
  expect(kept).not.toMatch(/jackfruit|eat you/)
  await other.taps('admin.leave')
  await other.sees('home.ask')
  await other.open(`${origin}/admin`)
  await other.sees('admin.password')

  await arjun.open(`${origin}/posts/${yes}`)
  await arjun.sees('thing.words')
  expect(await arjun.isThere('dispute.open')).toBe(false)
  await arjun.open(`${origin}/posts/${no}`)
  expect(await arjun.says('dispute.answered')).toContain('You can ask once more')
  await told('Arjun', 'hears that it stays with him')
}, 180_000)

it('what may be about a child takes a second tap, and whose it is a reason', async () => {
  const { origin, other, told } = played()
  // A planted mark, and nothing else.
  const text = `Nothing at all ${mark('child_sexual', 0.4)}`
  must(await createPost(family.call, { text, mediaIds: [], happened: null, circleIds: [family.circle.id] }))
  await other.tab.ask('Network.clearBrowserCookies')
  await signsInWith(other, origin, LAKSHMI.email, LAKSHMI.password)
  await other.open(`${origin}/admin`)
  await other.types('admin.password', LAKSHMI.password)
  await other.taps('admin.enter')
  await other.taps('admin.case')
  await other.taps('admin.look')
  await other.sees('admin.child-yes')
  expect(await other.isThere('admin.evidence')).toBe(false)
  await told('Kamala', 'is asked once more when a child may be in it')
  await fitsLargeLetters(other)
  await other.taps('admin.child-no')
  expect(await other.isThere('admin.evidence')).toBe(false)
  await other.taps('admin.look')
  await other.taps('admin.child-yes')
  expect(await other.says('admin.evidence')).toContain('Nothing at all')
  expect(await other.tab.run('document.body.innerText')).not.toContain('Arjun')
  await other.taps('admin.whose')
  await other.taps('admin.because')
  await expect.poll(() => other.says('admin.whose'), { timeout: 10_000 }).toContain('Arjun')
  await other.taps('admin.closed')
  await other.sees('admin.done')
}, 120_000)
