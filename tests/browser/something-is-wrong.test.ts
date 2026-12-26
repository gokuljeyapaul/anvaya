import { beforeAll, expect, it } from 'vitest'
import { must } from '../support/people'
import { dispute, mark, postOf } from '../support/safety'
import { writeTo } from '../support/letters'
import { createMemory } from '../support/memories'
import { createPost, writes } from '../support/timelines'
import { arjunAndPaati, fitsLargeLetters } from './support/family'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('safety')
let family: Awaited<ReturnType<typeof arjunAndPaati>>
beforeAll(async () => {
  family = await arjunAndPaati(played())
}, 90_000)

const isGone = 'document.body.innerText.includes("isn\'t open to you")'
const chooses = (kind: string) => `document.querySelector('[data-step="report.kind"][value="${kind}"]').click()`

it('Paati says that something is wrong, never sees it again, and takes that back', async () => {
  const { origin, other: paati, told } = played()
  const post = await writes(family.call, 'Send me your bank card, quickly', [family.circle])
  await paati.open(`${origin}/posts/${post}`)
  await paati.taps('report.open')
  await paati.sees('report.kind')
  expect(await paati.isThere('report.only-an-admin')).toBe(false)
  expect(await paati.isThere('report.send')).toBe(false)
  await paati.tab.run(chooses('child_sexual'))
  expect(await paati.says('report.only-an-admin')).toContain('Only one of the two people who look after Anvaya')
  await told('Kamala', 'is told what only an admin can undo')
  await fitsLargeLetters(paati)
  await paati.tab.run(chooses('fraud'))
  expect(await paati.isThere('report.only-an-admin')).toBe(false)
  await told('Kamala', 'chooses what is wrong')
  await paati.taps('report.send')
  await paati.sees('report.done')
  const said = String(await paati.tab.run('document.body.innerText'))
  expect(said).not.toContain('Arjun')
  await told('Kamala', 'has reported it')
  await paati.open(`${origin}/posts/${post}`)
  await expect.poll(() => paati.tab.run(isGone), { timeout: 10_000 }).toBe(true)

  await paati.open(`${origin}/me`)
  await paati.taps('reports.open')
  const listed = await paati.says('reports.report')
  expect(listed).toContain('Something that was shared')
  expect(listed).not.toContain('bank')
  await told('Kamala', 'sees what was reported')
  await fitsLargeLetters(paati)
  await paati.taps('report.take-back')
  await paati.sees('report.taken-back')
  await told('Kamala', 'has taken it back')
  await paati.open(`${origin}/posts/${post}`)
  await paati.sees('thing.words')
}, 120_000)

it('a letter, a memory and a story can be reported, and one’s own can’t', async () => {
  const { origin, other: paati, arjun } = played()
  const { call, circle, paati: paatis } = family
  const { id: paatiId } = must(await paatis('seeProfile', {}))
  const { id: letter } = must(await writeTo(call, circle, { id: paatiId }, 'A letter about the monsoon'))
  const memory = must(await createMemory(call, { title: 'The old house', text: 'With a well', circleIds: [circle.id] }))
  const { thread } = must(
    await call('ask', {
      ...{ circleId: circle.id, tellerId: paatiId, withoutJoining: false },
      question: { kind: 'text', text: 'What was there before the tree?' },
    }),
  )
  for (const place of [`letters/${letter}`, `memories/${memory.id}`, `threads/${thread.id}`]) {
    await paati.open(`${origin}/${place}`)
    await paati.taps('report.open')
    await paati.sees('report.kind')
  }
  await paati.tab.run(chooses('other'))
  await paati.taps('report.send')
  await paati.taps('report.take-back')
  await paati.sees('report.taken-back')
  await arjun.open(`${origin}/letters/${letter}`)
  await arjun.sees('thing.words')
  expect(await arjun.isThere('report.open')).toBe(false)
}, 120_000)

it('Paati blocks somebody after reading what it does, sees whom, and unblocks them', async () => {
  const { origin, other: paati, told } = played()
  const post = await writes(family.call, 'The mango tree is in flower', [family.circle])
  await paati.open(`${origin}/me`)
  await paati.taps('blocking.open')
  await paati.taps('blocking.who')
  expect(await paati.says('blocking.means')).toContain("They won't be told")
  await told('Kamala', 'is told what blocking does')
  await fitsLargeLetters(paati)
  await paati.taps('blocking.keep')
  expect(await paati.isThere('blocking.blocked')).toBe(false)
  await paati.taps('blocking.who')
  await paati.taps('blocking.yes')
  await paati.sees('blocking.done')
  expect(await paati.says('blocking.blocked')).toContain('Arjun')
  await told('Kamala', 'sees whom they blocked')
  await paati.open(`${origin}/posts/${post}`)
  await expect.poll(() => paati.tab.run(isGone), { timeout: 10_000 }).toBe(true)
  await paati.open(`${origin}/me/blocked`)
  await paati.taps('blocking.unblock')
  await expect.poll(() => paati.isThere('blocking.blocked'), { timeout: 10_000 }).toBe(false)
  // What was open before the block is over doesn't come up again by itself, but what is there can be opened.
  expect(await paati.isThere('blocking.means')).toBe(false)
  await paati.open(`${origin}/posts/${post}`)
  await paati.sees('thing.words')
}, 120_000)

it('Arjun reads that something stays with him, and asks a person to look', async () => {
  const { origin, arjun, told } = played()
  const { call, circle } = family
  const { id } = must(
    await createPost(call, {
      ...{ text: `The jackfruit war ${mark('threats', 0.5)}`, mediaIds: [], happened: null },
      circleIds: [circle.id],
    }),
  )
  await arjun.open(`${origin}/posts/${id}`)
  await arjun.sees('dispute.open')
  expect(await arjun.tab.run('document.body.innerText')).toContain('we are often wrong about that')
  expect(await arjun.says('dispute.changing')).toBe(
    'If you change it, we look again, but sometimes a person has to look first.',
  )
  await told('Arjun', 'reads that it stays with him')
  await arjun.taps('dispute.open')
  await arjun.sees('dispute.yes')
  await told('Arjun', 'is told what a person will see')
  await fitsLargeLetters(arjun)
  await arjun.taps('dispute.no')
  expect(await arjun.isThere('dispute.waits')).toBe(false)
  await arjun.taps('dispute.open')
  await arjun.taps('dispute.yes')
  expect(await arjun.says('dispute.waits')).toContain('A person will look at it')
  expect(await arjun.isThere('dispute.open')).toBe(false)
  await told('Arjun', 'waits for a person')
  // Asking again changes nothing.
  must(await dispute(call, postOf(id)))
}, 120_000)
