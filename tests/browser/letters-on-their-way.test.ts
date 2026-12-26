import { expect, it } from 'vitest'
import { linkTokenIn } from '../support/browser'
import { joins } from '../support/invitations'
import { livesIn } from '../support/letters'
import { arjunStartsACircle, must } from '../support/people'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('letters')

it('Arjun says where he lives, sends a letter by slow post, and finds it on its way', async () => {
  const { origin, local, arjun, told } = played()
  const { arjun: call } = await arjunStartsACircle(local)
  const cousins = must(await call('startCircle', { name: 'Cousins' }))
  const who = { kind: 'new', name: 'Meera', callName: 'Meera', language: 'en-IN' } as const
  const { linkUrl } = must(await call('invite', { circleId: cousins.id, who }))
  const meera = local.browser()
  must(await joins(meera, linkTokenIn(linkUrl ?? ''), { email: 'meera@example.com', password: 'banyan-tree-7' }))
  await livesIn(meera, 'Meera', ['Singapore', 'SG', 'Asia/Singapore'])

  await signsIn({ origin, arjun })
  // Nothing is on its way yet, so nothing leads there.
  await arjun.sees('help.need')
  await new Promise((later) => setTimeout(later, 2000))
  expect(await arjun.isThere('letters.open')).toBe(false)
  await arjun.open(`${origin}/post?circle=${cousins.id}`)
  await arjun.taps('post.way-write')
  await arjun.types('post.words', 'Do you remember the banyan tree?')
  await arjun.taps('post.when-slow')
  await arjun.taps('post.send')
  await arjun.sees('post.my-city')
  await told('Arjun', 'has to say where he lives')
  // On the page beside this one, so what he wrote stays.
  await livesIn(call, 'Arjun', ['Berlin', 'DE', 'Europe/Berlin'])
  await arjun.taps('post.send')
  if (await arjun.isThere('post.agree')) await arjun.taps('post.agree')
  await arjun.sees('post.done')
  await told('Arjun', 'has sent it by slow post')

  await arjun.open(`${origin}/`)
  await arjun.sees('letters.open')
  await told('Arjun', 'finds his letters from home')
  await arjun.taps('letters.open')
  expect(await arjun.says('letters.letter')).toMatch(/banyan tree[^]*Meera gets it on/)
  await told('Arjun', 'sees what is on its way')
  await arjun.taps('letters.letter')
  await arjun.taps('thing.take-away')
  await arjun.taps('thing.yes-take-away')
  await arjun.sees('thing.gone')
  await arjun.open(`${origin}/letters`)
  await expect
    .poll(() => arjun.tab.run('document.body.innerText'), { timeout: 10_000 })
    .toContain('None of your letters')
}, 180_000)
