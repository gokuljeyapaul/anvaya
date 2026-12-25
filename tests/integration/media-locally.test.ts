import { beforeEach, expect, it } from 'vitest'
import { newPerson } from '../support/circles'
import { startsLocally, watchTerminal } from '../support/local'
import { startMedia } from '../support/media'

const SLOW = 30_000
const IN_MEMORY = { DATABASE: 'memory', FILES: 'memory' }
const start = startsLocally()
beforeEach(() => {
  watchTerminal()
})

it(
  'the largest files can be set where the backend starts',
  async () => {
    const limits = { MEDIA_PICTURE_MAX_MB: '1', MEDIA_VOICE_MAX_MB: '2', MEDIA_VIDEO_MAX_MB: '3' }
    const { call } = await newPerson(await start({ ...IN_MEMORY, ...limits }), 'Arjun')
    const largest = async (kind: string, contentType: string) => {
      const sizes = [1, 2, 3, 4].map((mb) => startMedia(call, { kind, contentType, bytes: mb * 1_000_000 }))
      return (await Promise.all(sizes)).filter(({ ok }) => ok).length
    }
    expect(await largest('picture', 'image/png')).toBe(1)
    expect(await largest('voice', 'audio/webm')).toBe(2)
    expect(await largest('video', 'video/mp4')).toBe(3)
  },
  SLOW,
)

it.each([
  ['MEDIA_PICTURE_MAX_MB', '0'],
  ['MEDIA_VOICE_MAX_MB', '-5'],
  ['MEDIA_VIDEO_MAX_MB', 'fifty'],
  ['MEDIA_VIDEO_MAX_MB', '50MB'],
])(
  'refuses to start with %s=%s',
  async (setting, value) => {
    await expect(start({ ...IN_MEMORY, [setting]: value })).rejects.toThrow(setting)
  },
  SLOW,
)
