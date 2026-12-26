import { beforeAll, expect, it } from 'vitest'
import { must } from '../support/people'
import { mark } from '../support/safety'
import { changePost, createPost } from '../support/timelines'
import { arjunAndPaati, fitsLargeLetters, signsInWith } from './support/family'
import { playsWithTwoPhones } from './support/two-phones'

const LAKSHMI = { name: 'Lakshmi', email: 'lakshmi@example.com', password: 'jasmine-1996', language: 'en-IN' } as const
const played = playsWithTwoPhones('admin-before', { admin: LAKSHMI })
let family: Awaited<ReturnType<typeof arjunAndPaati>>
beforeAll(async () => {
  family = await arjunAndPaati(played())
}, 90_000)

const HTML = 'document.body.innerHTML'
// Planted marks, and nothing else.
const CHILD = mark('child_sexual', 0.4)
const BEFORE = ['The first words', 'The second words'] as const
const NEWEST = 'The newest words'

it('an admin sees what it said before too, and what a yes and a no do to it', async () => {
  const { origin, other, told } = played()
  const [first, second] = BEFORE
  const circleIds = [family.circle.id]
  const { id } = must(
    await createPost(family.call, { text: `${first} ${CHILD}`, mediaIds: [], happened: null, circleIds }),
  )
  for (const text of [second, NEWEST]) must(await changePost(family.call, id, { text: `${text} ${CHILD}` }))
  await other.tab.ask('Network.clearBrowserCookies')
  await signsInWith(other, origin, LAKSHMI.email, LAKSHMI.password)
  await other.open(`${origin}/admin`)
  await other.types('admin.password', LAKSHMI.password)
  await other.taps('admin.enter')
  await other.taps('admin.case')
  await other.taps('admin.look')
  await other.sees('admin.child-yes')
  const hidden = async () => {
    const html = await other.tab.run(HTML)
    for (const words of [...BEFORE, NEWEST]) expect(html).not.toContain(words)
    expect(await other.isThere('admin.before')).toBe(false)
  }
  await hidden()
  await other.taps('admin.child-yes')
  expect(await other.says('admin.evidence')).toContain(NEWEST)
  expect(await other.says('admin.evidence')).not.toContain(first)
  const before = await other.says('admin.before')
  expect(before).toContain('What it said before')
  // The last one first.
  expect(before.indexOf('The second words')).toBeGreaterThan(0)
  expect(before.indexOf('The first words')).toBeGreaterThan(before.indexOf('The second words'))
  const means = await other.says('admin.for-all')
  expect(means).toContain('One answer is for all of it')
  expect(means).toContain('only the newest')
  expect(means).toContain('stays closed')
  await told('Kamala', 'sees what it said before')
  await fitsLargeLetters(other)

  await other.taps('admin.back')
  await other.sees('admin.case')
  await hidden()
  await other.taps('admin.case')
  await other.sees('admin.look')
  await hidden()
}, 180_000)
