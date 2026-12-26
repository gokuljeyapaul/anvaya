import { expect, it } from 'vitest'
import { linkTokenIn } from '../support/browser'
import { joins } from '../support/invitations'
import { APPA_LOGIN, appaIn, arjunStartsACircle, must } from '../support/people'
import { createPost, seesIn } from '../support/timelines'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('new')

it('what Appa shares is new for Arjun until he opens it, and not when it only went past', async () => {
  const { origin, local, arjun, told } = played()
  const { arjun: call, circle } = await arjunStartsACircle(local)
  const who = { kind: 'already_here', personId: appaIn(circle) }
  const invited = must(await call('invite', { circleId: circle.id, who } as never))
  const appas = local.browser()
  must(await joins(appas, linkTokenIn(invited.linkUrl ?? ''), APPA_LOGIN))
  for (const text of ['The well behind our school', 'The bus to Madurai'])
    must(await createPost(appas, { circleIds: [circle.id], text }))
  must(await createPost(call, { circleIds: [circle.id], text: 'My own walk' }))
  // Everything shared is looked at first, and then it is there for the others.
  await expect.poll(async () => (await seesIn(call, circle)).length, { timeout: 20_000 }).toBe(3)
  const news = () =>
    arjun.tab.run(
      `[...document.querySelectorAll('[data-step="circle.card"] b')].filter((one) => one.textContent === 'New').length`,
    )
  const circles = async () => must(await call('seeCircles', {})).items.map(({ hasNew }) => hasNew)
  const opens = (words: string) =>
    arjun.tab.run(
      `[...document.querySelectorAll('[data-step="circle.card"]')].find((one) => one.textContent.includes('${words}')).click()`,
    )

  await signsIn({ origin, arjun })
  const shows = async (many: number) => {
    await arjun.open(`${origin}/circles/${circle.id}`)
    await arjun.sees('circle.card')
    await expect.poll(news, { timeout: 5000 }).toBe(many)
  }
  // His own is never new, and seeing the cards is not opening them.
  await shows(2)
  await told('Arjun', 'sees what is new')
  await shows(2)
  await opens('Madurai')
  await arjun.sees('thing.words')
  await shows(1)
  expect(await circles()).toEqual([true])
  await opens('school')
  await arjun.sees('thing.words')
  await shows(0)
  await told('Arjun', 'has opened all of it')
  expect(await circles()).toEqual([false])
}, 180_000)
