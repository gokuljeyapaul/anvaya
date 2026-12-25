import type { Row } from './marks'

/**
 * Jobs in which Sarvam is below the mark today. Each still shows as "BELOW THE MARK".
 * Its score may not drop under `floor`, which is what it scored when it was written down here.
 * Raise a floor when a job improves, and remove the job once it reaches its mark. Never lower one for a prompt.
 * Recording more stories changes the score for a fair reason, so write the new score here in that same commit.
 */
export const KNOWN_GAPS: Partial<Record<Row, { floor: number; why: string }>> = {
  letterWarmth: { floor: 0.846, why: 'a Hindi letter to a grandmother slips from आप to तुम once' },
  words: { floor: 0.777, why: 'offers everyday words' },
  helperDoubt: { floor: 0, why: "picks something to do when it should say it isn't sure" },
}
