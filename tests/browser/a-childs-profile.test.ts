import { expect, it } from 'vitest'
import { createPost, seePost } from '../support/timelines'
import { seeChildren } from '../support/children'
import { arjunStartsACircle, must } from '../support/people'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('child')

it('Arjun makes a profile for his child, changes it, and removes it with everything in it', async () => {
  const { origin, local, arjun, told } = played()
  const { arjun: call, circle } = await arjunStartsACircle(local)
  await signsIn({ origin, arjun })
  const words = () => arjun.tab.run('document.body.innerText')

  await arjun.open(`${origin}/me`)
  await arjun.taps('children.open')
  await arjun.sees('children.new')
  await told('Arjun', 'has no child here yet')
  await arjun.taps('children.new')
  await arjun.types('child.name', 'Kuttima')
  await arjun.tab.run(`(() => {
    const field = document.querySelector('[data-step="child.age"]')
    field.value = '4-6'
    field.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  await arjun.taps('child.make')
  await expect.poll(words).toContain('Say first that you are')
  expect(must(await seeChildren(call)).items).toEqual([])
  await arjun.taps('child.guardian')
  await expect.poll(words).not.toContain('Say first that you are')
  await told('Arjun', 'says that he is the father')
  await arjun.taps('child.make')
  await arjun.sees('child.change')
  const [child] = must(await seeChildren(call)).items
  expect(child).toMatchObject({ name: 'Kuttima', ageBand: '4-6' })
  await told('Arjun', 'has made a profile')

  await arjun.holds(360, 640)
  await arjun.needsLetters(24)
  expect(await arjun.tab.run('document.documentElement.scrollWidth')).toBe(360)
  await told('Arjun', 'needs large letters')
  await arjun.needsLetters(16)
  await arjun.holds(390, 844)
  await arjun.taps('child.change')
  await arjun.types('child.name', ' Ammu')
  await arjun.taps('child.save')
  await arjun.sees('child.saved')
  expect(must(await seeChildren(call)).items).toMatchObject([{ name: 'Kuttima Ammu' }])

  const about = { text: 'Her first tooth', mediaIds: [], happened: null, circleIds: [circle.id], forChildId: child?.id }
  const { id } = must(await createPost(call, about))
  await arjun.taps('child.remove')
  await arjun.sees('child.yes-remove')
  await told('Arjun', 'is told what goes with it')
  await arjun.taps('child.yes-remove')
  await arjun.sees('child.removed')
  expect(await words()).toContain('What you shared for them stays yours')
  await told('Arjun', 'has removed it')
  expect(must(await seeChildren(call)).items).toEqual([])
  const post = must(await seePost(call, id))
  expect([post.text, post.forChild]).toEqual(['Her first tooth', undefined])
}, 180_000)
