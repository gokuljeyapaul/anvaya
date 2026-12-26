import { beforeAll, expect, it } from 'vitest'
import { must } from '../support/people'
import { arjunAndPaati, fitsLargeLetters } from './support/family'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('names')
let family: Awaited<ReturnType<typeof arjunAndPaati>>
beforeAll(async () => {
  family = await arjunAndPaati(played())
}, 90_000)

const ALL = 'document.body.innerText'
const WHOM = `[...document.querySelectorAll('[data-step="circle.person"]')].map((one) => one.textContent)`

it('Paati says beside somebody that their name is wrong, and of the circle too', async () => {
  const { origin, other: paati, told } = played()
  await paati.open(`${origin}/circles/${family.circle.id}`)
  await paati.sees('circle.person')
  // Never beside themselves.
  const whom = String(await paati.tab.run(WHOM))
  expect(whom).toContain('Arjun')
  expect(whom).not.toContain('Kamala')
  expect(await paati.isThere('report.person')).toBe(false)
  await paati.taps('circle.person')
  await paati.sees('report.person')
  await told('Kamala', 'taps somebody in the circle')
  await fitsLargeLetters(paati)
  await paati.taps('report.person')
  await paati.sees('report.kind')
  expect(await paati.tab.run(ALL)).toContain('A name or a picture of somebody')
  await paati.open(`${origin}/circles/${family.circle.id}`)
  await paati.taps('report.circle')
  await paati.sees('report.kind')
  expect(await paati.tab.run(ALL)).toContain('The name of a circle')
}, 90_000)

it('Paati says that the title of a story is wrong', async () => {
  const { origin, other: paati, told } = played()
  const { id: tellerId } = must(await family.paati('seeProfile', {}))
  const question = { kind: 'text' as const, text: 'What was there before the tree?' }
  const asked = { circleId: family.circle.id, tellerId, withoutJoining: false, question }
  const { thread } = must(await family.call('ask', asked))
  await paati.open(`${origin}/threads/${thread.id}`)
  await paati.sees('report.open')
  // It has no title yet.
  expect(await paati.isThere('report.thread')).toBe(false)
  const seen = must(await family.call('seeThread', { threadId: thread.id }))
  const changedAt = seen.changedAt ?? ''
  must(await family.call('renameThread', { threadId: thread.id, title: 'Before the tree', changedAt }))
  // A look at it comes first.
  await expect
    .poll(async () => must(await family.paati('seeThread', { threadId: thread.id })).title, { timeout: 10_000 })
    .toBe('Before the tree')
  await paati.open(`${origin}/threads/${thread.id}`)
  expect(await paati.says('listen.title')).toContain('Before the tree')
  await told('Kamala', 'reads the title of a story')
  await fitsLargeLetters(paati)
  await paati.taps('report.thread')
  await paati.sees('report.kind')
  expect(await paati.tab.run(ALL)).toContain('A title')
}, 90_000)
