import { describe, expect, it } from 'vitest'
import { createStandInSarvam } from '../support/sarvam'

function handOver({ ai }: ReturnType<typeof createStandInSarvam>, bytes: number[] | string = 'OggS and sound') {
  const recording = new Blob([typeof bytes === 'string' ? bytes : new Uint8Array(bytes)])
  return ai.speech.startTranscription({
    audio: recording.stream(),
    bytes: recording.size,
    language: 'ta-IN',
    names: [],
  })
}

describe('the kind of recording', () => {
  it.each([
    ['MPEG 1', [0xff, 0xfb, 0x90, 0x64]],
    ['MPEG 2', [0xff, 0xf3, 0xc0, 0xc4]],
    ['MPEG 2.5', [0xff, 0xe3, 0x18, 0xc4]],
  ])('knows an mp3 without a title: %s', async (_kind, bytes) => {
    const sarvam = createStandInSarvam()
    await handOver(sarvam, bytes)
    expect(sarvam.sent.find(({ step }) => step === 'upload')?.type).toBe('audio/mpeg')
  })

  // Told the wrong type, Sarvam hears nonsense and still says it finished. Refusing is fine too.
  it.each([
    ['MPEG 4', [0xff, 0xf1, 0x50, 0x80]],
    ['MPEG 2', [0xff, 0xf9, 0x50, 0x80]],
  ])('never calls an AAC recording an mp3: %s', async (_kind, bytes) => {
    const sarvam = createStandInSarvam()
    await handOver(sarvam, bytes).catch(() => null)
    expect(sarvam.sent.find(({ step }) => step === 'upload')?.type).not.toBe('audio/mpeg')
  })

  it.each([
    ['nothing at all', []],
    ['a photo', [0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46]],
    ['a text file', [0xff, 0xfe, 0x68, 0, 0x69, 0]],
    ['a film that is not sound', 'RIFF\0\0\0\0AVI '],
  ])('sends nobody %s', async (_what, bytes) => {
    const sarvam = createStandInSarvam()
    await expect(handOver(sarvam, bytes)).rejects.toMatchObject({ name: 'NotARecording' })
    expect(sarvam.sent).toEqual([])
  })
})

describe('when Sarvam or its storage has trouble', () => {
  it('never starts the paid work when the recording did not arrive', async () => {
    const sarvam = createStandInSarvam()
    sarvam.answers.set('upload', () => new Response('expired', { status: 403 }))
    await expect(handOver(sarvam)).rejects.toThrow()
    expect(sarvam.steps()).not.toContain('start')
  })

  it('never sends a recording, or fetches a story, over an open connection', async () => {
    const sarvam = createStandInSarvam()
    const open = { file_url: 'http://storage.test/private-link' }
    sarvam.answers.set('upload-link', () => Response.json({ upload_urls: { recording: open } }))
    sarvam.answers.set('download-link', () => Response.json({ download_urls: { '0.json': open } }))
    await expect(handOver(sarvam)).rejects.toThrow()
    await expect(sarvam.ai.speech.fetchTranscript('job-1')).rejects.toThrow()
    expect(sarvam.sent.filter(({ url }) => !url.startsWith('https://'))).toEqual([])
  })

  it.each([
    ['failed', { job_state: 'Failed', job_details: [] }],
    ['is still running', { job_state: 'Running' }],
    ['finished without the recording', { job_state: 'Completed', job_details: [{ state: 'InternalError' }] }],
    ['finished with nothing to show', { job_state: 'Completed', job_details: [{ state: 'Success', outputs: [] }] }],
  ])('has no transcript when the job %s', async (_what, status) => {
    const sarvam = createStandInSarvam()
    sarvam.answers.set('status', () => Response.json(status))
    await expect(sarvam.ai.speech.fetchTranscript('job-1')).rejects.toMatchObject({ name: 'TranscriptionFailed' })
  })

  it.each([
    ['no sound', { audios: [] }],
    ['empty sound', { audios: [''] }],
  ])('never passes off %s as a question read aloud', async (_what, answer) => {
    const sarvam = createStandInSarvam()
    sarvam.answers.set('speak', () => Response.json(answer))
    await expect(sarvam.ai.voice.readAloud({ text: 'நன்றி', language: 'ta-IN' })).rejects.toThrow()
  })
})

it('counts each job at the price of whoever does it', () => {
  const sarvam = createStandInSarvam().ai.prices
  const mixed = createStandInSarvam({
    AI_STORY: 'ollama',
    OLLAMA_API_KEY: 'another-secret-key',
    OLLAMA_MODEL: 'some-model',
  })
  expect(Object.values(sarvam).every((price) => price > 0)).toBe(true)
  expect(mixed.ai.prices).toEqual({ ...sarvam, translatePerLine: 0, readStory: 0 })
})
