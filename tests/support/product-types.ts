import type { Language } from '@anvaya/shared'

export interface StillWorking {
  status: 'working'
}
export interface Letter {
  status: 'done'
  text: string
  seconds: number
}

/** The rest of what Sarvam can do for us. No screen uses these yet. */
export interface Products {
  /** Writes down neatly what somebody said. Every call is short: whoever asks decides when to look again. */
  dictation: {
    startTidying: (input: {
      audio: ReadableStream<Uint8Array>
      bytes: number
      language: Language
    }) => Promise<{ jobId: string }>
    /** Only reads. Whoever saves the letter has it forgotten afterwards, so nothing is lost if we stop in between. */
    fetchLetter: (jobId: string) => Promise<StillWorking | Letter>
    /** Once a letter is saved, or we gave up on it. Safe to repeat. A job that is still working can't be deleted yet. */
    forgetLetter: (jobId: string) => Promise<StillWorking | { status: 'forgotten' }>
  }
  /** Reads cleaned pictures of handwritten pages, in the order they are given. Every call is short here too. */
  pages: {
    /** The same pages give the same job, so asking again never pays twice. */
    startReading: (input: { pages: ArrayBuffer[]; language: Language }) => Promise<{ jobId: string }>
    /** What the writer may have crossed out is in `doubtful`, in order, and not in the text. */
    fetchReading: (jobId: string) => Promise<StillWorking | { status: 'done'; text: string; doubtful: string[] }>
  }
  /** For letters. Stories stay with the reader that knows the whole story. */
  translation: { translate: (input: { text: string; from: Language; to: Language }) => Promise<string> }
  /** The sample goes with every request, and is never kept as a saved voice. */
  cloneVoice: {
    readAloud: (input: {
      sample: ArrayBuffer
      text: string
      language: Language
      consent: unknown
    }) => Promise<{ audio: ArrayBuffer; contentType: string }>
  }
}
export type Product = keyof Products

const CALLS: { [P in Product]: (keyof Products[P])[] } = {
  dictation: ['startTidying', 'fetchLetter', 'forgetLetter'],
  pages: ['startReading', 'fetchReading'],
  translation: ['translate'],
  cloneVoice: ['readAloud'],
}

/** The calls a product still lacks. */
export function missingFrom(port: unknown, name: Product): string[] {
  const found = new Map<string, unknown>(Object.entries(port ?? {}))
  return CALLS[name].filter((call) => typeof found.get(call) !== 'function')
}
