import type { Row } from './marks'

/**
 * Jobs in which Sarvam is below the mark today. Each still shows as "BELOW THE MARK".
 * Its score may not drop under `floor`, which is what it scored when it was written down here.
 * Raise a floor when a job improves, and remove the job once it reaches its mark. Never lower one.
 */
export const KNOWN_GAPS: Partial<Record<Row, { floor: number; why: string }>> = {}
