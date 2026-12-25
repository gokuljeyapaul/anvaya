import { describe, expect, it } from 'vitest'
import { chooseAi } from '../../api/src/choose-ai'

const JOBS = 'https://api.sarvam.ai/speech-to-text/job/v1'
const LINK = 'https://storage.test/file'

/** Sarvam, answering as it does when all goes well. */
function sarvamHearing(output: unknown = { language_code: 'ta-IN', words: [{ text: 'பல்', start: 0.1, end: 0.5 }] }) {
  const sent: { url: string; type: string | null }[] = []
  const answers: Record<string, unknown> = {
    [JOBS]: { job_id: 'job-1' },
    [`${JOBS}/upload-files`]: { upload_urls: { recording: { file_url: LINK } } },
    [`${JOBS}/job-1/start`]: {},
    [`${JOBS}/job-1/status`]: {
      job_state: 'Completed',
      job_details: [{ state: 'Success', outputs: [{ file_name: '0.json' }] }],
    },
    [`${JOBS}/download-files`]: { download_urls: { '0.json': { file_url: LINK } } },
    [LINK]: output,
  }
  const send: typeof fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    sent.push({ url, type: new Headers(init?.headers).get('content-type') })
    return Promise.resolve(Response.json(answers[url]))
  }
  const { speech } = chooseAi(
    { AI_SPEECH: 'sarvam', SARVAM_API_KEY: 'k', SARVAM_CALLBACK_TOKEN: 't', SARVAM_CALLBACK_URL: 'https://a.test' },
    send,
  )
  const start = (bytes: number[] | string) =>
    speech.startTranscription({
      audio: new Blob([typeof bytes === 'string' ? bytes : new Uint8Array(bytes)]).stream(),
      bytes: bytes.length,
      language: 'ta-IN',
      names: [],
    })
  return { speech, start, sent }
}

describe('handing a recording to Sarvam', () => {
  // Told nothing, Sarvam once heard a whole story as a single word, and called it finished.
  it.each([
    ['audio/webm', [0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0]],
    ['audio/mp4', '\0\0\0\x1cftypisom'],
    ['audio/ogg', 'OggS\0\0\0\0'],
    ['audio/wav', 'RIFF\0\0\0\0WAVE'],
    ['audio/mpeg', 'ID3\0\0\0\0\0'],
  ])('says it is %s, from the recording itself', async (type, bytes) => {
    const { start, sent } = sarvamHearing()
    await start(bytes)
    expect(sent.find(({ url }) => url === LINK)?.type).toBe(type)
  })

  it('refuses a file that is not a recording, before anything is paid for', async () => {
    const { start, sent } = sarvamHearing()
    await expect(start('<html>oops</html>')).rejects.toMatchObject({ name: 'NotARecording' })
    expect(sent).toEqual([])
  })

  it('never calls an empty transcript a finished story', async () => {
    const { speech } = sarvamHearing({ language_code: 'ta-IN', words: [] })
    await expect(speech.fetchTranscript('job-1')).rejects.toMatchObject({ name: 'NothingHeard' })
  })
})
