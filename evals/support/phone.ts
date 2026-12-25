import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { secondsOfWav } from '../../api/src/integrations/sarvam/sound'

/** What a WebM file starts with. Playing back needs no more than this. */
export const START_OF_WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])

/** What a WAV file starts with. */
export const START_OF_WAV = new TextEncoder().encode('RIFF\0\0\0\0WAVEfmt ')

const RATE = 24_000
const BYTES_PER_SAMPLE = 2
/** The longest sample that voice copying takes. */
const LONGEST_SECONDS = 15

/** The made voice from our tests, 13 seconds long, in a format that voice copying takes. No real person's. */
export function madeVoice(): Uint8Array<ArrayBuffer> {
  const story = fileURLToPath(new URL('../../tests/recorded/tooth-story.webm', import.meta.url))
  const wav = wavOf(converted(['-v', 'error', '-i', story, ...PLAIN, 'pipe:1']))
  const said = secondsOfWav(wav.buffer) ?? 0
  const real = (wav.length - WAV_HEADER) / (RATE * BYTES_PER_SAMPLE)
  if (said !== real || said <= 0 || said > LONGEST_SECONDS) throw new Error('The made voice has the wrong length')
  return wav
}

/** Only the sound itself. ffmpeg can't write a true WAV header into a pipe: it doesn't know the length yet. */
const PLAIN = ['-ac', '1', '-ar', String(RATE), '-f', 's16le']
const WAV_HEADER = 44

/** Mono, 16 bits a sample. */
export function wavOf(sound: Uint8Array): Uint8Array<ArrayBuffer> {
  const wav = new Uint8Array(WAV_HEADER + sound.length)
  const view = new DataView(wav.buffer)
  const write = (at: number, text: string) => {
    wav.set(new TextEncoder().encode(text), at)
  }
  write(0, 'RIFF')
  view.setUint32(4, wav.length - 8, true)
  write(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, RATE, true)
  view.setUint32(28, RATE * BYTES_PER_SAMPLE, true)
  view.setUint16(32, BYTES_PER_SAMPLE, true)
  view.setUint16(34, 8 * BYTES_PER_SAMPLE, true)
  write(36, 'data')
  view.setUint32(40, sound.length, true)
  wav.set(sound, WAV_HEADER)
  return wav
}

/** How long any recording really lasts, whatever it says about itself. */
export function secondsOf(sound: Uint8Array): number {
  return converted(['-v', 'error', '-i', 'pipe:0', ...PLAIN, 'pipe:1'], sound).length / (RATE * BYTES_PER_SAMPLE)
}

const ROOM = 'anoisesrc=color=pink:amplitude=0.02:sample_rate=24000'
const MIX = '[0:a]highpass=f=150,lowpass=f=5000[voice];[voice][1:a]amix=inputs=2:duration=first:normalize=0'
const ARGUMENTS =
  `-v error -i pipe:0 -f lavfi -i ${ROOM} -filter_complex ${MIX} -ac 1 -c:a libopus -b:a 24k -f webm pipe:1`.split(' ')

/** Makes a clean voice sound like a phone in a room: less range, some hiss, and the format phones record. */
export function onAPhone(sound: ArrayBuffer): Uint8Array<ArrayBuffer> {
  return converted(ARGUMENTS, new Uint8Array(sound))
}

function converted(args: string[], input?: Uint8Array): Uint8Array<ArrayBuffer> {
  const { status, stdout } = spawnSync('ffmpeg', args, { input, maxBuffer: 20_000_000 })
  if (status !== 0) throw new Error('ffmpeg could not make the recording')
  return new Uint8Array(stdout)
}
