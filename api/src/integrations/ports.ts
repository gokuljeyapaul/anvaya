import type { Language, Scene, Transcript } from '@anvaya/shared'

/** What Anvaya needs from the outside world. Core modules import these, never a vendor. */

export interface SpeechPort {
  startTranscription(input: { audio: ReadableStream; language?: Language; names: string[] }): Promise<{ jobId: string }>
  fetchTranscript(jobId: string): Promise<Transcript>
}

export interface VoicePort {
  readAloud(input: { text: string; language: Language }): Promise<ArrayBuffer>
}

export interface LanguagePort {
  translate(input: { text: string; from: Language; to: Language }): Promise<string>
  transliterate(input: { text: string; from: Language; to: Language }): Promise<string>
}

export interface StoryPort {
  suggest(transcript: Transcript): Promise<{ words: string[]; nextQuestion: string }>
  /** Suggestions only: every scene is still checked against the transcript. */
  direct(transcript: Transcript): Promise<Scene[]>
}

export interface TemporaryLink {
  url: string
  /** ISO 8601, in UTC. */
  expiresAt: string
}

export interface FilesPort {
  uploadLink(input: { path: string; contentType: string }): Promise<TemporaryLink>
  playLink(path: string): Promise<TemporaryLink>
  exists(path: string): Promise<boolean>
  read(path: string): Promise<ReadableStream>
  remove(paths: string[]): Promise<void>
}

export interface EmailPort {
  send(input: { to: string; subject: string; text: string }): Promise<void>
}

export interface DatabasePort {
  query<Row>(sql: string, params?: readonly unknown[]): Promise<Row[]>
  /** Everything inside happens, or none of it does. */
  transaction<T>(work: (db: DatabasePort) => Promise<T>): Promise<T>
}

/** Passwords go in here and are never stored, logged or returned. */
export interface SignInPort {
  /** Null when the email already has an account. */
  signUp(input: { email: string; password: string }): Promise<SignedIn | null>
  /** Null when the email and password don't match. Never says which was wrong. */
  signIn(input: { email: string; password: string }): Promise<SignedIn | null>
  loginFor(sessionToken: string): Promise<{ loginId: string } | null>
  endSession(sessionToken: string): Promise<void>
  startGoogle(): Promise<{ url: string }>
  finishGoogle(input: { code: string; state: string }): Promise<(SignedIn & { name: string }) | null>
  sendPasswordReset(email: string): Promise<void>
  /** Also ends every other session. False when the token is no longer good. */
  finishPasswordReset(input: { token: string; password: string }): Promise<boolean>
}

export interface SignedIn {
  loginId: string
  sessionToken: string
}
