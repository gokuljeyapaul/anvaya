import { chooseAi } from '../../api/src/choose-ai'
import { everythingAsked, jobIdOf, keep } from './asked'
import type { AskedFile } from './asked'
import { guarded } from './guard'
import { SETTINGS } from './services'
import { pause } from './until-done'

const MOST_TRIES = 5

/** Dictate keeps a recording for a week. Every one whose result is saved is deleted, which is free. Gives back the rest. */
export async function forgetLetters(): Promise<{ jobId: string; isOver: boolean }[]> {
  const { dictation } = chooseAi(
    SETTINGS.sarvam,
    guarded('dictation', (input, init) => fetch(input, init)),
  )
  const left: { jobId: string; isOver: boolean }[] = []
  for (const one of everythingAsked()) {
    const { step, isForgotten, isOver = false } = one.asked
    const jobId = jobIdOf(one.asked)
    if (step !== 'dictate' || jobId === undefined || isForgotten) continue
    // Its answer is still to come, and would be lost.
    if (!isOver || !(await isGone(one, () => dictation.forgetLetter(jobId)))) left.push({ jobId, isOver })
  }
  return left
}

async function isGone(one: AskedFile, forget: () => Promise<{ status: string }>): Promise<boolean> {
  for (let tries = 0; tries < MOST_TRIES; tries += 1) {
    if (tries > 0) await pause()
    const { status } = await forget().catch(() => ({ status: 'failed' }))
    if (status !== 'forgotten') continue
    keep(one, { isForgotten: true })
    return true
  }
  return false
}
