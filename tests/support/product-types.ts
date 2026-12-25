import type { Language } from '@anvaya/shared'

/** The rest of what Sarvam can do for us. No screen uses these yet. */
export interface Products {
  /** Writes down neatly what somebody said. */
  dictation: { tidy: (input: { audio: ReadableStream; language: Language }) => Promise<{ text: string }> }
  /** Reads cleaned pictures of handwritten pages, in the order they are given. */
  pages: { read: (input: { pages: ArrayBuffer[]; language: Language }) => Promise<{ text: string }> }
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
