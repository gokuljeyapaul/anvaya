/** What AI is asked for. A fixed list, because a line in a log may hold nothing that anybody else chose. */
export const AI_JOBS = [
  'transcribe',
  'translate',
  'suggest',
  'direct',
  'judge',
  'spell',
  'read_aloud',
  'tidy',
  'read_pages',
  'translate_letter',
  'copy_voice',
  'hear',
  'understand',
] as const
/** The same for looking at what is shared. */
export const SAFETY_JOBS = ['listen', 'look_at_words', 'look_at_picture'] as const
export const AI_PROVIDERS = ['sarvam', 'ollama', 'rehearsal'] as const
export const AI_OUTCOMES = ['answered', 'working', 'refused', 'failed'] as const

export type AiJob = (typeof AI_JOBS)[number]
export type SafetyJob = (typeof SAFETY_JOBS)[number]

/** Who does a job, and by which instructions of ours. */
export interface Maker {
  provider: (typeof AI_PROVIDERS)[number]
  model: string
  /** A fingerprint of them, from `fingerprintOf`. Null when there are none. */
  instructions: string | null
}
export type Makers<Job extends string = AiJob> = Record<Job, Maker>

/** How one call to an AI went. Never what was asked or answered. What nobody knows is null. */
export interface AiCall extends Maker {
  job: AiJob | SafetyJob
  /** 1 for the first. */
  attempt: number
  ms: number | null
  tokensIn: number | null
  tokensOut: number | null
  seconds: number | null
  pages: number | null
  /** What was set aside for it. */
  paise: number | null
  /** We had the answer already, so nobody was asked. */
  reused: boolean
  /** `working` was asked too early, and `refused` would fail every time. */
  outcome: (typeof AI_OUTCOMES)[number]
  /** The name of what went wrong, such as "Sarvam429". */
  error: string | null
}

/** Changes whenever our instructions do. Short, and no secret: only for telling two versions apart. */
export function fingerprintOf(instructions: string): string {
  let hash = 0x811c9dc5
  for (const byte of new TextEncoder().encode(instructions)) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0
  return hash.toString(16).padStart(8, '0')
}

/** Everything by one maker, such as a stand-in. */
export const allBy = <Job extends string>(jobs: readonly Job[], maker: Maker) =>
  Object.fromEntries(jobs.map((job) => [job, maker])) as Makers<Job>
