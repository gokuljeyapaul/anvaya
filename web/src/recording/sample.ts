/** How many times a second. Enough for everything in a voice. */
const RATE = 24_000
const HEADER_BYTES = 44

export interface Sample {
  audio: Blob
  ms: number
}

/** Turns what the phone recorded into plain sound, which is all that a voice can be copied from. Throws if it can't. */
export async function asSample(recording: Blob): Promise<Sample> {
  // Reading it with this rate gives it this rate.
  const heard = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await recording.arrayBuffer())
  const { length } = heard
  const all = Array.from({ length: heard.numberOfChannels }, (_, n) => heard.getChannelData(n))
  const one = Float32Array.from({ length }, (_, at) => all.reduce((sum, some) => sum + (some[at] ?? 0), 0) / all.length)
  return { audio: wavOf(one, RATE), ms: Math.round((length / RATE) * 1000) }
}

/** A WAV file with one channel of 16 bits. */
export function wavOf(sound: Float32Array, rate: number): Blob {
  const size = sound.length * 2
  const view = new DataView(new ArrayBuffer(HEADER_BYTES + size))
  const word = (at: number, text: string) => {
    new Uint8Array(view.buffer).set(new TextEncoder().encode(text), at)
  }
  word(0, 'RIFF')
  view.setUint32(4, HEADER_BYTES - 8 + size, true)
  word(8, 'WAVE')
  word(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  word(36, 'data')
  view.setUint32(40, size, true)
  for (const [n, loud] of sound.entries()) {
    view.setInt16(HEADER_BYTES + n * 2, Math.round(Math.max(-1, Math.min(1, loud)) * 32_767), true)
  }
  return new Blob([view], { type: 'audio/wav' })
}
