import { expect, it } from 'vitest'
import { chooseSafety } from '../../api/src/choose-safety'
import { WrongSetting } from '../../api/src/choices'

const nobody = () => Promise.reject(new Error('No test may ask anybody'))
const files = { read: nobody }
const choose = (settings: Record<string, string>) => () => chooseSafety(settings, nobody, files)

it('looks with whoever does the AI, and only pretends while building', () => {
  const pretending = choose({ AI: 'rehearsal' })().prices
  expect(choose({})().prices).toEqual(pretending)
  // Ollama can't do it.
  expect(choose({ AI: 'ollama' })().prices).toEqual(pretending)
  const real = choose({ AI: 'sarvam', SARVAM_API_KEY: 'a-very-secret-key' })().prices
  expect(real).not.toEqual(pretending)
  expect(choose({ SAFETY: 'sarvam', SARVAM_API_KEY: 'a-very-secret-key' })().prices).toEqual(real)
})

it('says plainly that nothing could be shared without a key', () => {
  const without: Record<string, string>[] = [{ AI: 'sarvam' }, { SAFETY: 'sarvam', SARVAM_API_KEY: '' }]
  for (const settings of without) {
    expect(choose(settings)).toThrow(WrongSetting)
    expect(choose(settings)).toThrow(/SARVAM_API_KEY.*nothing could be shared/)
  }
})

it('can’t be turned off', () => {
  expect(choose({ SAFETY: 'off' })).toThrow('SAFETY=off')
})
