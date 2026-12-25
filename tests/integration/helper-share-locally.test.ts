import { beforeEach, expect, it } from 'vitest'
import { newPerson } from '../support/circles'
import { allowsAi, startHelper, tellHelper } from '../support/helper'
import { madeUpRecording, put, startsLocally, watchTerminal } from '../support/local'
import { must } from '../support/people'

const SLOW = 30_000
const IN_MEMORY = { DATABASE: 'memory', FILES: 'memory' }
const start = startsLocally()
beforeEach(() => {
  watchTerminal()
})

it(
  'how much one person can say to the helper in a day can be set where the backend starts',
  async () => {
    const local = await start({ ...IN_MEMORY, HELPER_DAILY_MAX: '1' })
    const { call } = await newPerson(local, 'Kamala')
    await allowsAi(call)
    const { conversationId } = must(await startHelper(call))
    const recording = madeUpRecording()
    const says = async () => {
      const { audioId, uploadUrl } = must(
        await call('startUpload', { contentType: 'audio/webm', bytes: recording.length }),
      )
      expect((await put(uploadUrl, recording)).ok).toBe(true)
      return must(await tellHelper(call, conversationId, { kind: 'said', audioId, pendingId: null }))
    }
    expect((await says()).wants).toBe('words')
    expect((await says()).says).toMatch(/tomorrow/i)
  },
  SLOW,
)

// To have no helper at all, there is HELPER=off.
it.each(['0', '-1', '7.5', 'forty'])(
  'refuses to start with HELPER_DAILY_MAX=%s',
  async (wrong) => {
    const starting = start({ ...IN_MEMORY, HELPER_DAILY_MAX: wrong })
    await expect(starting).rejects.toThrow('HELPER_DAILY_MAX')
  },
  SLOW,
)
