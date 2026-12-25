import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/** What a WebM file starts with. Playing back needs no more than this. */
export const START_OF_WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])

/** What a WAV file starts with. */
export const START_OF_WAV = new TextEncoder().encode('RIFF\0\0\0\0WAVEfmt ')

/** The made voice from our tests, 13 seconds long, in a format that voice copying takes. No real person's. */
export function madeVoice(): Uint8Array<ArrayBuffer> {
  const story = fileURLToPath(new URL('../../tests/recorded/tooth-story.webm', import.meta.url))
  return converted(['-v', 'error', '-i', story, '-ac', '1', '-ar', '24000', '-f', 'wav', 'pipe:1'])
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
