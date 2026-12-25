import { expect, it } from 'vitest'
import { anvayaSettingsIn } from '../../api/src/anvaya-settings'

const [ONE, OTHER, THIRD] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()] as const
const read = (ADMINS?: string) => anvayaSettingsIn({ ADMINS }).admins

it('names one or two accounts, or nobody', () => {
  for (const nobody of [undefined, '', ' ']) expect(read(nobody)).toEqual([])
  expect(read(ONE)).toEqual([ONE])
  expect(read(`${ONE.toUpperCase()}, ${OTHER}`)).toEqual([ONE, OTHER])
})

it.each(['arjun@example.com', `${ONE},`, `${ONE},${ONE}`, `${ONE},${OTHER},${THIRD}`])(
  'anything else stops the app from starting, without saying what it was: %s',
  (wrong) => {
    expect(() => read(wrong)).toThrow('ADMINS must be')
    expect(() => read(wrong)).not.toThrow(wrong)
  },
)
