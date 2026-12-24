import type { Row } from './marks'

/**
 * Jobs in which Sarvam is below the mark today. Each still shows as "BELOW THE MARK".
 * Its score may not drop under `floor`, which is what it scored when it was written down here.
 * Raise a floor when a job improves, and remove the job once it reaches its mark. Never lower one for a prompt.
 * Recording more stories changes the score for a fair reason, so write the new score here in that same commit.
 */
export const KNOWN_GAPS: Partial<Record<Row, { floor: number; why: string }>> = {
  words: { floor: 0.777, why: 'offers everyday words' },
  directing: { floor: 0.416, why: 'the tooth story is called sad, and loses its tooth tree' },
}
