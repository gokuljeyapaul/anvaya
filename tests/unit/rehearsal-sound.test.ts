import { expect, it } from 'vitest'
import { createFakeAi } from '../../api/src/integrations/fake'

it('rehearses reading aloud with a sound that a phone can play', async () => {
  const { voice, cloneVoice } = createFakeAi()
  const asked = { text: 'Once upon a time', language: 'en-IN' } as const
  const copied = { ...asked, sample: new ArrayBuffer(8), consent: null as never }
  for (const said of [await voice.readAloud(asked), await cloneVoice.readAloud(copied)]) {
    const view = new DataView(said.audio)
    const word = (at: number) => new TextDecoder().decode(said.audio.slice(at, at + 4))
    expect([said.contentType, word(0), word(8), word(36)]).toEqual(['audio/wav', 'RIFF', 'WAVE', 'data'])
    const [bytesEachSecond, size] = [view.getUint32(28, true), view.getUint32(40, true)]
    expect(size).toBe(said.audio.byteLength - 44)
    expect(size / bytesEachSecond).toBeGreaterThan(1)
  }
})
