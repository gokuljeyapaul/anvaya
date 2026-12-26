const RATE = 8000
const SECONDS = 2
const HEADER_BYTES = 44

/** What a rehearsal hears instead of a voice: one soft tone that fades, as a WAV file. */
export function madeUpSound(): ArrayBuffer {
  const count = RATE * SECONDS
  const size = count * 2
  const file = new ArrayBuffer(HEADER_BYTES + size)
  const view = new DataView(file)
  const word = (at: number, text: string) => {
    new Uint8Array(file).set(new TextEncoder().encode(text), at)
  }
  word(0, 'RIFF')
  view.setUint32(4, HEADER_BYTES - 8 + size, true)
  word(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, RATE, true)
  view.setUint32(28, RATE * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  word(36, 'data')
  view.setUint32(40, size, true)
  for (let at = 0; at < count; at += 1) {
    const loud = Math.sin((at / RATE) * 330 * 2 * Math.PI) * (1 - at / count)
    view.setInt16(HEADER_BYTES + at * 2, Math.round(loud * 6000), true)
  }
  return file
}
