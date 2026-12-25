import { expect, it } from 'vitest'
import { anvayaSettingsIn } from '../../api/src/anvaya-settings'

const [ONE, OTHER, THIRD] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()] as const
const read = (ADMINS?: string) => anvayaSettingsIn({ ADMINS }).admins

it('names one or two accounts, or nobody', () => {
  for (const nobody of [undefined, '', ' ', 'none']) expect(read(nobody)).toEqual([])
  expect(read(ONE)).toEqual([ONE])
  expect(read(`${ONE.toUpperCase()}, ${OTHER}`)).toEqual([ONE, OTHER])
})

it.each(['arjun@example.com', `${ONE},`, `${ONE},${ONE}`, `${ONE},${OTHER},${THIRD}`])(
  'anything badly written is nobody, and the app starts all the same: %s',
  (wrong) => {
    expect(read(wrong)).toEqual([])
  },
)
