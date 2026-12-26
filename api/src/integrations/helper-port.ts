import type { Language } from '@anvaya/shared'

/** For the voice helper. It gets what somebody said to it and the names they may mean, and nothing else. */
export interface HelperPort {
  /** One short thing somebody said, of 30 seconds at most. Empty when nobody spoke. */
  hear(input: { audio: Blob; language: Language; names: string[] }): Promise<string>
  understand(input: { said: string; language: Language; names: string[] }): Promise<Understood>
}

export interface Understood {
  /** `news`, `play`, `ask`, `message`, `stop` or `unclear`. A model may still say anything else. */
  want: string
  /** One of the names it was given, or null. */
  name: string | null
  /** They want something that the helper has no way to do. `want` is then `unclear`. */
  isBeyondIt?: boolean
}
