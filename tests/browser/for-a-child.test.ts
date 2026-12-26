import type { Thread } from '@anvaya/shared'
import { expect, it } from 'vitest'
import { createChild } from '../support/children'
import { send } from '../support/circles'
import { keepChildOut } from '../support/parents'
import { arjunStartsACircle, must } from '../support/people'
import { createPost, seePost } from '../support/timelines'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('for-a-child')

const SLOW_SHELF = `(() => {
  const real = window.fetch
  window.fetch = async (...what) => {
    const url = what[0] instanceof Request ? what[0].url : String(what[0])
    if (/children\\/[^/]+\\/(stories|posts)/.test(url)) await new Promise((resolve) => setTimeout(resolve, 1500))
    return real(...what)
  }
})()`

it('Arjun shares and asks something for his child, and finds it on the child’s page', async () => {
  const { origin, local, arjun, told } = played()
  const { arjun: call, circle } = await arjunStartsACircle(local)
  const child = must(await createChild(call, circle))
  const before = must(
    await createPost(call, { text: 'She said crow', mediaIds: [], happened: null, circleIds: [circle.id] }),
  )
  await signsIn({ origin, arjun })
  const words = () => arjun.tab.run('document.body.innerText')

  // On a slow line, what loads later must not push a button away from under a finger.
  await arjun.tab.ask('Page.enable')
  await arjun.tab.ask('Page.addScriptToEvaluateOnNewDocument', { source: SLOW_SHELF })
  await arjun.open(`${origin}/children/${child.id}`)
  await arjun.sees('child.share')
  const place = () => arjun.tab.run(`document.querySelector('[data-step="child.share"]').getBoundingClientRect().top`)
  const first = await place()
  await new Promise((resolve) => setTimeout(resolve, 2500))
  expect(await place()).toBe(first)
  await arjun.taps('child.share')
  await arjun.taps('post.way-write')
  await arjun.types('post.words', 'Her first tooth')
  await arjun.sees('post.child')
  expect(await words()).toContain('reads the nickname Kuttima')
  expect(await arjun.says('post.when-now')).toContain('ten minutes')
  await told('Arjun', 'shares something for his child')
  await arjun.taps('post.send')
  if (await arjun.isThere('post.agree')) await arjun.taps('post.agree')
  await arjun.sees('calm.opens')
  await arjun.taps('post.back')
  await arjun.sees('child.post')
  expect(await arjun.says('child.post')).toContain('Her first tooth')
  await told('Arjun', 'finds it on the child’s page')

  await arjun.taps('child.ask')
  await arjun.taps('ask.write')
  await arjun.types('ask.question', 'Which lullaby did you sing?')
  expect(await words()).toContain('reads the nickname Kuttima')
  await told('Arjun', 'asks something for his child')
  await arjun.taps('ask.send')
  await arjun.sees('ask.link')
  await arjun.sees('calm.opens')
  expect(await words()).toContain('Send the link after that')
  await told('Arjun', 'gets a link that opens later')

  await arjun.open(`${origin}/posts/${before.id}`)
  await arjun.taps('thing.change')
  await arjun.taps('post.child')
  await told('Arjun', 'says that an older post is for his child')
  await arjun.taps('thing.save')
  await expect
    .poll(async () => must(await seePost(call, before.id)).forChild?.name, { timeout: 10_000 })
    .toBe('Kuttima')
  await expect.poll(words, { timeout: 10_000 }).toContain('for Kuttima')
  await arjun.sees('calm.opens')
  await told('Arjun', 'sees that it waits anew')

  must(await keepChildOut(call, child.id, circle))
  const asked = must(await send<{ items: Thread[] }>(call, 'seeThreads', { circleId: circle.id })).items[0]?.id
  await arjun.open(`${origin}/threads/${String(asked)}`)
  expect(await arjun.says('gathering.kept-back')).toContain('stays yours alone')
  // It never opens for anybody.
  expect(await arjun.isThere('calm.opens')).toBe(false)
  expect(await arjun.isThere('gathering.somebody-else')).toBe(false)
  expect(await arjun.isThere('gathering.waiting-for')).toBe(false)
  await told('Arjun', 'reads that his question was kept back, because his child isn’t in the circle any more')
}, 180_000)
