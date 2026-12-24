import { spawnSync } from 'node:child_process'

/** What a WebM file starts with. Playing back needs no more than this. */
export const START_OF_WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])

const ROOM = 'anoisesrc=color=pink:amplitude=0.02:sample_rate=24000'
const MIX = '[0:a]highpass=f=150,lowpass=f=5000[voice];[voice][1:a]amix=inputs=2:duration=first:normalize=0'
const ARGUMENTS =
  `-v error -i pipe:0 -f lavfi -i ${ROOM} -filter_complex ${MIX} -ac 1 -c:a libopus -b:a 24k -f webm pipe:1`.split(' ')

/** Makes a clean voice sound like a phone in a room: less range, some hiss, and the format phones record. */
export function onAPhone(sound: ArrayBuffer): Uint8Array<ArrayBuffer> {
  const { status, stdout } = spawnSync('ffmpeg', ARGUMENTS, { input: new Uint8Array(sound), maxBuffer: 20_000_000 })
  if (status !== 0) throw new Error('ffmpeg could not make the phone recording')
  return new Uint8Array(stdout)
}
