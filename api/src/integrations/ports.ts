import type { Scene, Transcript } from '@anvaya/shared'

/** What Anvaya needs from the outside world. Core modules import these, never a vendor. */

export interface SpeechPort {
  startTranscription(input: { audio: ReadableStream; language?: string; names: string[] }): Promise<{ jobId: string }>
  fetchTranscript(jobId: string): Promise<Transcript>
}

export interface VoicePort {
  readAloud(input: { text: string; language: string }): Promise<ArrayBuffer>
}

export interface LanguagePort {
  translate(input: { text: string; from: string; to: string }): Promise<string>
  transliterate(input: { text: string; from: string; to: string }): Promise<string>
}

export interface StoryPort {
  suggest(transcript: Transcript): Promise<{ words: string[]; nextQuestion: string }>
  /** Suggestions only: every scene is still checked against the transcript. */
  direct(transcript: Transcript): Promise<Scene[]>
}

export interface FilesPort {
  uploadLink(path: string): Promise<string>
  playLink(path: string): Promise<string>
  read(path: string): Promise<ReadableStream>
  remove(paths: string[]): Promise<void>
}

export interface EmailPort {
  send(input: { to: string; subject: string; text: string }): Promise<void>
}
