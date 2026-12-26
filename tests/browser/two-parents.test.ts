import { expect, it } from 'vitest'
import { seeChildren } from '../support/children'
import { must } from '../support/people'
import { arjunAndPaati, fitsLargeLetters } from './support/family'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('two-parents')

it('a child is seen in a circle once both who look after them have said yes', async () => {
  const play = played()
  const { origin, arjun, other: paati, told } = play
  const { call, circle, paati: paatiCall } = await arjunAndPaati(play)
  const wordsOf = (phone: typeof arjun) => () => phone.tab.run('document.body.innerText')

  // As easy as with one parent in one circle: where he comes from is chosen already.
  await arjun.open(`${origin}/circles/${circle.id}`)
  await arjun.taps('circle.my-children')
  await arjun.taps('children.new')
  await arjun.types('child.name', 'Kuttima')
  const isChosen = `document.querySelector('[data-step="child.circle"]').getAttribute('aria-pressed')`
  expect(await arjun.tab.run(isChosen)).toBe('true')
  await arjun.taps('child.guardian')
  await told('Arjun', 'makes a page for his child')
  await fitsLargeLetters(arjun)
  await arjun.taps('child.make')
  expect(await arjun.says('child.place')).toContain('Everybody there sees the nickname Kuttima')
  await told('Arjun', 'sees where his child is seen')
  const [child] = must(await seeChildren(call)).items
  if (!child) throw new Error('No child was made')

  await arjun.taps('parent.open')
  await arjun.taps('parent.ask')
  await arjun.sees('parent.yes-ask')
  expect(await wordsOf(arjun)()).toContain("you can't take that back")
  await told('Arjun', 'reads what it means to ask Paati')
  await arjun.taps('parent.yes-ask')
  await arjun.sees('parent.take-back')
  await told('Arjun', 'has asked Paati')

  await paati.open(`${origin}/`)
  await paati.sees('parent.request')
  await told('Kamala', 'is asked at home')
  await fitsLargeLetters(paati)
  await paati.taps('parent.yes')
  await expect.poll(wordsOf(paati)).toContain('Say first that you are the parent')
  await paati.taps('parent.guardian')
  await paati.taps('parent.yes')
  expect(await paati.says('child.place')).toContain('once you say yes too')
  expect(await paati.isThere('child.remove')).toBe(false)
  await told('Kamala', 'looks after her too, and has left the circle out')

  await arjun.open(`${origin}/children/${child.id}`)
  await arjun.sees('child.take-back-yes')
  // Nobody sees her there yet, so there is nothing to stop.
  expect(await arjun.isThere('child.keep-out')).toBe(false)
  await arjun.taps('child.take-back-yes')
  await arjun.sees('child.allow')
  await arjun.taps('child.allow')
  await arjun.sees('child.take-back-yes')
  await told('Arjun', 'could take his yes back')

  await arjun.open(`${origin}/post?child=${child.id}`)
  await arjun.taps('post.way-write')
  await arjun.types('post.words', 'Her first tooth')
  await arjun.taps('post.send')
  if (await arjun.isThere('post.agree')) await arjun.taps('post.agree')
  await expect.poll(wordsOf(arjun), { timeout: 10_000 }).toContain('it waits for a yes from')
  expect(await arjun.isThere('post.allow-child')).toBe(false)
  await told('Arjun', 'reads whose yes is missing')

  await paati.taps('child.allow')
  await paati.sees('child.keep-out')
  await arjun.taps('post.send')
  await arjun.sees('calm.opens')

  await arjun.open(`${origin}/children/${child.id}`)
  await arjun.taps('child.keep-out')
  await arjun.sees('child.yes-keep-out')
  await told('Arjun', 'is told what goes from there')
  await arjun.taps('child.yes-keep-out')
  await arjun.sees('child.allow')
  expect(await arjun.says('child.place')).toContain('has said yes')
  await arjun.open(`${origin}/post?child=${child.id}`)
  await arjun.taps('post.way-write')
  await arjun.types('post.words', 'Her second tooth')
  await arjun.taps('post.send')
  await arjun.sees('post.allow-child')
  await told('Arjun', 'can say yes right there')
  await fitsLargeLetters(arjun)
  await arjun.taps('post.allow-child')
  await arjun.sees('calm.opens')

  await arjun.open(`${origin}/circles/${circle.id}`)
  expect(await arjun.says('circle.child')).toMatch(/Kuttima\s+with you and |Kuttima\s+with .+ and you/)
  await told('Arjun', 'finds his child on the page of the circle')

  await paati.taps('parent.step-back')
  await paati.sees('parent.yes-step-back')
  await told('Kamala', 'reads what goes when she stops')
  await paati.taps('parent.yes-step-back')
  await paati.sees('parent.stopped')
  expect(must(await seeChildren(paatiCall)).items).toEqual([])
}, 240_000)
