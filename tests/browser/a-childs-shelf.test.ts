import { expect, it } from 'vitest'
import { createChild, seeShelf } from '../support/children'
import { arjunStartsACircle, must } from '../support/people'
import { asksAnswersListens } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('shelf')

it('Arjun hears a story of Appa to its end, and only then puts it on the shelf of his child', async () => {
  const { origin, local, arjun, other: appa, told } = played()
  const { arjun: call, circle } = await arjunStartsACircle(local)
  const child = must(await createChild(call, circle))
  await asksAnswersListens({ origin, arjun, appa, told: () => Promise.resolve() })
  const [thread] = must(await call('seeThreads', { circleId: circle.id })).items
  if (!thread) throw new Error('The question never arrived')
  const { turns } = must(await call('seeThread', { threadId: thread.id }))
  const story = turns.find(({ kind }) => kind === 'story')
  if (!story) throw new Error('Appa told nothing')
  const show = { turnId: story.id, status: 'approved' as const, keepScenes: [0, 1] }
  await expect.poll(async () => (await call('directShow', show)).ok, { timeout: 15_000 }).toBe(true)

  await arjun.open(`${origin}/threads/${thread.id}`)
  await arjun.sees('shelf.choose')
  await told('Arjun', 'can choose the story for his child')
  await arjun.taps('shelf.choose')
  await arjun.types('shelf.title', 'The tooth tree')
  await told('Arjun', 'gives it a title')
  await arjun.taps('shelf.look')
  await arjun.sees('shelf.play')
  const mayPut = () => arjun.tab.run(`!document.querySelector('[data-step="shelf.put"]').disabled`)
  expect(await mayPut()).toBe(false)
  expect(await arjun.isThere('show.scene')).toBe(true)
  await told('Arjun', 'sees what his child would get')
  await arjun.taps('shelf.play')
  await told('Arjun', 'hears it')
  await expect.poll(mayPut, { timeout: 20_000 }).toBe(true)
  expect(must(await seeShelf(call, child.id)).items).toEqual([])
  await told('Arjun', 'has heard all of it')

  await arjun.taps('shelf.put')
  await arjun.sees('shelf.back')
  expect(must(await seeShelf(call, child.id)).items).toEqual([
    { turnId: story.id, title: 'The tooth tree', isOpen: true },
  ])
  await told('Arjun', 'has put it on the shelf')
  await arjun.taps('shelf.back')
  await arjun.sees('shelf.off')

  // What the child would see has changed, so Arjun has to look again.
  must(await call('directShow', { ...show, status: 'off', keepScenes: [] }))
  await arjun.open(`${origin}/children/${child.id}`)
  await arjun.sees('shelf.again')
  await told('Arjun', 'has to look at it again')
  await arjun.holds(360, 640)
  await arjun.needsLetters(24)
  expect(await arjun.tab.run('document.documentElement.scrollWidth')).toBe(360)
  await told('Arjun', 'needs large letters')
  await arjun.taps('shelf.off')
  await expect.poll(async () => must(await seeShelf(call, child.id)).items, { timeout: 10_000 }).toEqual([])
}, 180_000)
