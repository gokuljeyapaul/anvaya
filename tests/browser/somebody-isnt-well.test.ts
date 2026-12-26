import { everyHelpline, helpFor, helplinesFor, HOME_COUNTRY } from '@anvaya/shared'
import type { LineToCall } from '@anvaya/shared'
import { expect, it } from 'vitest'
import { arjunStartsACircle } from '../support/people'
import { mark } from '../support/safety'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('help')
const phonesOf = (lines: LineToCall[]) => lines.flatMap(({ phones }) => phones)

it('somebody who writes that they aren’t well sees whom to call, small, and the rest after one tap', async () => {
  const { origin, local, arjun, other, told } = played()
  // Always there, for somebody without an account too.
  await other.open(`${origin}/`)
  await other.taps('help.need')
  const all = await other.says('help.need')
  for (const phone of phonesOf(everyHelpline(HOME_COUNTRY))) expect(all).toContain(phone)

  await arjunStartsACircle(local)
  await signsIn({ origin, arjun, told })
  await arjun.sees('help.need')
  await arjun.holds(360, 640)
  await arjun.taps('home.ask')
  await arjun.sees('ask.record')
  if (await arjun.isThere('ask.who')) await arjun.taps('ask.who')
  await arjun.taps('ask.write')
  await arjun.types('ask.question', `Today is a hard day for me. ${mark('self_harm', 0.9)}`)
  await arjun.taps('ask.send')
  await arjun.sees('check.help')
  const { first, more } = helpFor(HOME_COUNTRY, false)
  const closed = await arjun.says('check.help')
  for (const phone of phonesOf(first)) expect(closed).toContain(phone)
  for (const phone of phonesOf(more)) expect(closed).not.toContain(phone)
  expect(await arjun.hasInSight('check.help')).toBe('all')
  const height = `document.querySelector('[data-step="check.help"]').getBoundingClientRect().height`
  // A quarter of this phone.
  expect(await arjun.tab.run(height)).toBeLessThanOrEqual(160)
  await told('Arjun', 'is shown whom to call')

  await arjun.taps('help.more')
  const help = await arjun.says('check.help')
  for (const phone of phonesOf(helplinesFor(HOME_COUNTRY, false))) expect(help).toContain(phone)
  expect(help).not.toContain('Childline')
  expect(help).toContain('Not in India?')
  await told('Arjun', 'opens the rest')
  await arjun.taps('help.more')

  await arjun.needsLetters(24)
  await told('Arjun', 'needs large letters')
  expect(await arjun.hasInSight('help.call')).toBe('all')
  expect(await arjun.tab.run('document.documentElement.scrollWidth')).toBe(360)

  // Whatever became of the question, it goes with it.
  await arjun.sees('ask.link')
  await arjun.sees('check.help')
}, 120_000)
