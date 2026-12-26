import { HELPLINES, helplinesFor } from '@anvaya/shared'
import { expect, it } from 'vitest'
import { arjunStartsACircle } from '../support/people'
import { mark } from '../support/safety'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('help')

it('somebody who writes that they aren’t well is shown where to find help, in sight and in words', async () => {
  const { origin, local, arjun, told } = played()
  await arjunStartsACircle(local)
  await signsIn({ origin, arjun, told })

  await arjun.holds(360, 640)
  await arjun.taps('home.ask')
  await arjun.sees('ask.record')
  if (await arjun.isThere('ask.who')) await arjun.taps('ask.who')
  await arjun.taps('ask.write')
  await arjun.types('ask.question', `Today is a hard day for me. ${mark('self_harm', 0.9)}`)
  await arjun.taps('ask.send')
  await arjun.sees('check.help')
  await told('Arjun', 'is shown where to find help')
  expect(await arjun.hasInSight('check.help')).not.toBe('nothing')
  const help = await arjun.says('check.help')
  for (const { name, phone, orPhone = phone } of helplinesFor(false)) {
    for (const words of [name, phone, orPhone]) expect(help).toContain(words)
  }
  expect(help).not.toContain(HELPLINES.find(({ onlyForChildren }) => onlyForChildren)?.phone)
  expect(help).toContain('Not in India?')

  await arjun.holds(390, 844)
  expect(await arjun.hasInSight('check.help')).toBe('all')
  await arjun.holds(360, 640)
  await arjun.needsLetters(24)
  await told('Arjun', 'needs large letters')
  expect(await arjun.hasInSight('check.help')).toBe('some')

  // Whatever became of the question, it goes with it.
  await arjun.sees('ask.link')
  await arjun.sees('check.help')
}, 120_000)
