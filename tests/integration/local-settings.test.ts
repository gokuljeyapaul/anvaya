import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appaSends, listen, madeUpRecording, startsLocally, watchTerminal } from '../support/local'
import { arjunAsksAppa, must, storyIn } from '../support/people'
import { SECRETS } from '../support/sarvam'
import { temporaryFolders } from '../support/temporary'
import { atHome } from '../support/home'

/** Long enough for a busy machine to start a database from nothing, twice. */
const SLOW = 30_000
const IN_MEMORY = { DATABASE: 'memory', FILES: 'memory' }
const start = startsLocally()
const newFolder = temporaryFolders()

beforeEach(() => {
  watchTerminal()
})
afterEach(() => vi.unstubAllGlobals())

it(
  'carries recordings with nothing kept on disk',
  async () => {
    const local = await start(IN_MEMORY)
    const asked = await arjunAsksAppa(local)
    const recording = madeUpRecording()
    await appaSends(local, asked.linkUrl, recording)

    const { url } = must(await asked.arjun('play', { turnId: (await storyIn(asked)).id }))
    expect(new URL(url).origin).toBe(new URL(local.url()).origin)
    expect(Buffer.from((await listen(url)).bytes).equals(recording)).toBe(true)
    const part = await listen(url, 'bytes=0-1')
    expect(part.status).toBe(206)
    expect([...part.bytes]).toEqual([...recording.slice(0, 2)])
  },
  SLOW,
)

it(
  'lets only one server use a folder at a time, so they never spoil it for each other',
  async () => {
    const DATA_FOLDER = await newFolder()
    const first = await start({ DATA_FOLDER })
    const { arjun } = await arjunAsksAppa(first)

    await expect(start({ DATA_FOLDER })).rejects.toThrow(DATA_FOLDER)
    must(await atHome(arjun))
    await first.close()
    const second = await start({ DATA_FOLDER })
    expect((await atHome(second.browser())).ok).toBe(false)
  },
  SLOW,
)

describe('listening with Sarvam, which has to call back', () => {
  /** Nothing here may reach the network. */
  const asked = vi.fn(() => Promise.reject(new Error('Asked the network')))
  beforeEach(() => {
    asked.mockClear()
    vi.stubGlobal('fetch', asked)
  })

  it.each([
    ['AI', ''],
    ['AI', 'http://anvaya.example.com/callbacks/speech'],
    ['AI', 'https://localhost:8787/callbacks/speech'],
    ['AI_SPEECH', 'https://127.0.0.1/callbacks/speech'],
    ['AI_SPEECH', 'https://[::1]/callbacks/speech'],
    ['AI_SPEECH', 'https://192.168.1.20/callbacks/speech'],
    ['AI_SPEECH', 'https://10.0.0.2/callbacks/speech'],
    ['AI_SPEECH', 'anvaya.example.com'],
  ])('refuses %s=sarvam at an address Sarvam could never reach: %j', async (setting, url) => {
    const starting = start({ ...IN_MEMORY, ...SECRETS, [setting]: 'sarvam', SARVAM_CALLBACK_URL: url })
    await expect(starting).rejects.toThrow('SARVAM_CALLBACK_URL')
    expect(asked).not.toHaveBeenCalled()
  })

  it(
    'starts with a public address, and asks Sarvam nothing until there is a story',
    async () => {
      const SARVAM_CALLBACK_URL = 'https://tunnel.example.com/callbacks/speech'
      const local = await start({ ...IN_MEMORY, ...SECRETS, AI_SPEECH: 'sarvam', SARVAM_CALLBACK_URL })
      await local.close()
      expect(asked).not.toHaveBeenCalled()
    },
    SLOW,
  )
})
