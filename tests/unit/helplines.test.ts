import { callAddress, digitByDigit, HELP_ABROAD, HELPLINES, helplinesFor } from '@anvaya/shared'
import { expect, it } from 'vitest'

const phones = (forChild: boolean) => helplinesFor(forChild).map(({ phone }) => phone)

it('somebody grown up is shown Tele-MANAS first, and then the emergency number', () => {
  expect(phones(false)).toEqual(['14416', '112'])
})

it('for a child, Childline comes first, and nobody else is sent there', () => {
  expect(phones(true)).toEqual(['1098', '14416', '112'])
})

it('has only the numbers that the owner agreed to, all of them for India', () => {
  const all = HELPLINES.flatMap(({ phone, orPhone }) => (orPhone ? [phone, orPhone] : [phone]))
  expect(all.toSorted()).toEqual(['1098', '112', '14416', '1800-891-4416'])
  expect(new Set(HELPLINES.map(({ country }) => country))).toEqual(new Set(['IN']))
  expect(HELP_ABROAD).toBe('https://findahelpline.com')
})

it('a tap calls the number, and a screen reader says it digit by digit', () => {
  expect(callAddress('1800-891-4416')).toBe('tel:18008914416')
  expect(digitByDigit('1800-891-4416')).toBe('1 8 0 0, 8 9 1, 4 4 1 6')
  expect(digitByDigit('112')).toBe('1 1 2')
})
