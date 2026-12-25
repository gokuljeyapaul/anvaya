import { expect, it } from 'vitest'
import { wavOf } from '../../evals/support/phone'
import { secondsOfWav } from '../../api/src/integrations/sarvam/sound'

it('writes a WAV header that says how long the sound really is', () => {
  const wav = wavOf(new Uint8Array(13 * 24_000 * 2))
  const view = new DataView(wav.buffer)
  expect(secondsOfWav(wav.buffer)).toBe(13)
  expect(view.getUint32(4, true)).toBe(wav.length - 8)
  expect(view.getUint32(40, true)).toBe(wav.length - 44)
})
