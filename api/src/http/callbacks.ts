import type { Hono } from 'hono'
import type { SpeechPort } from '../integrations/ports'
import type { Jobs } from '../jobs'
import { AppError } from './app-error'

/** Messages from outside services. Not part of the contract, because the interface never sends them. */
export function addCallbacks(app: Hono, speech: SpeechPort, jobs: Jobs): void {
  app.post('/callbacks/speech', async (c) => {
    const jobId = await speech.readCallback(c.req.raw)
    if (jobId === null) throw new AppError('sign_in_required')
    // Answer at once: the transcript is fetched afterwards.
    jobs.transcriptReady(jobId)
    return c.json({ done: true })
  })
}
