import { expect, it } from 'vitest'
import { appaIn, arjunStartsACircle, must } from '../support/people'
import { createPost } from '../support/timelines'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('circles')

it('Arjun pins the circles he wants first, at most three, and finds them so at home', async () => {
  const { origin, local, arjun, told } = played()
  const { arjun: call, circle } = await arjunStartsACircle(local)
  const others = []
  for (const name of ['Cousins in Singapore', 'The temple street', 'Raman and sons'])
    others.push(must(await call('startCircle', { name })))
  must(await createPost(call, { circleIds: [circle.id], text: 'The crows know.' }))
  expect(appaIn(circle)).toBeTruthy()

  await signsIn({ origin, arjun })
  await arjun.open(`${origin}/circles`)
  await arjun.sees('circle.pin')
  const names = (inside: string) =>
    arjun.tab.run(`[...document.querySelectorAll('${inside}')].map((b) => b.textContent)`)
  const listed = () => names('.lines b')
  // Something arrived only there.
  const [cousins, street, sons] = ['Cousins in Singapore', 'The temple street', 'Raman and sons']
  expect(await listed()).toEqual(['Raman family', cousins, street, sons])
  await told('Arjun', 'sees his circles')

  const pin = async (name: string) => {
    await arjun.tab.run(
      `[...document.querySelectorAll('.lines li')].find((one) => one.textContent.includes('${name}')).querySelector('[data-step="circle.pin"]').click()`,
    )
  }
  const inOrder = async (...order: string[]) => {
    await expect.poll(listed, { timeout: 10_000 }).toEqual(order)
  }
  await pin(sons)
  await inOrder(sons, 'Raman family', cousins, street)
  await pin(street)
  await inOrder(sons, street, 'Raman family', cousins)
  await pin(cousins)
  await inOrder(sons, street, cousins, 'Raman family')
  await told('Arjun', 'has pinned three')
  await pin('Raman family')
  await expect
    .poll(() => arjun.tab.run('document.querySelector("[role=alert]").textContent'), { timeout: 10_000 })
    .toContain('three')
  await told('Arjun', 'can pin no more than three')
  expect(must(await call('seeCircles', {})).items.map(({ pinned }) => pinned)).toEqual([null, 3, 2, 1])
  await pin(street)
  await inOrder(sons, cousins, 'Raman family', street)

  await arjun.open(`${origin}/`)
  await arjun.sees('circle.open')
  expect(await names('[data-step="circle.open"] .name')).toEqual([sons, cousins, 'Raman family', street])
  await told('Arjun', 'finds them so at home')

  await arjun.holds(360, 640)
  await arjun.open(`${origin}/circles`)
  await arjun.needsLetters(24)
  await arjun.sees('circle.pin')
  expect(await arjun.tab.run('document.documentElement.scrollWidth')).toBe(360)
  await told('Arjun', 'needs large letters')
}, 180_000)
