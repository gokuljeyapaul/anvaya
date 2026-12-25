import type { Language, NewPasskey, Transcript, UsedPasskey } from '@anvaya/shared'
import type { HelperPort } from './helper-port'

export type { HelperPort, Understood } from './helper-port'

/** What Anvaya needs from the outside world. Core modules import these, never a vendor. */

/** What a failed provider knows. Anything else that goes wrong may have cost money, and is worth another try. */
interface Failure {
  /** False only when it surely did none of the work, so nothing was paid. */
  charged: boolean
  /** `give_up` when the same request would fail every time. */
  next: 'retry' | 'give_up' | 'wait_for_credits'
}

/** Named after what went wrong. Never says what was asked or answered, because that may quote the story. */
export class AiFailed extends Error {
  readonly failure: Failure

  constructor(name: string, failure: Failure, message = name) {
    super(message)
    this.name = name
    this.failure = failure
  }
}

export interface SpeechPort {
  startTranscription(input: {
    audio: ReadableStream
    language: Language
    names: string[]
    /** Told the job's id just before the paid work starts: the finished message can arrive before this returns. */
    beforeStart?: (jobId: string) => Promise<void>
  }): Promise<{ jobId: string }>
  /** The finished job's id, or null when the message is not really from the speech service. */
  readCallback(request: Request): Promise<string | null>
  fetchTranscript(jobId: string): Promise<Transcript>
}

export interface VoicePort {
  readAloud(input: { text: string; language: Language }): Promise<{ audio: ArrayBuffer; contentType: string }>
}

export interface SpellingPort {
  /** The same sounds, in the letters of another language. */
  transliterate(input: { text: string; from: Language; to: Language }): Promise<string>
}

/** Everything that needs the whole story in mind. */
export interface StoryPort {
  /** One translation for each line, in order. Lines of one story belong in one call: they explain each other. */
  translate(input: { lines: string[]; from: Language; to: Language }): Promise<string[]>
  /** `word` is a position in the transcript. Meanings are written in `language`. */
  suggest(input: { transcript: Transcript; language: Language }): Promise<Suggestions>
  /** Suggestions only, from one reading. Everything here is still checked against the transcript. */
  direct(transcript: Transcript): Promise<Direction>
}

/** Decides what kind of story it is, and whether it is gentle enough for a show. */
export interface JudgePort {
  story(transcript: Transcript): Promise<Judgement>
}

/** `memory`, `tale`, `recipe` or `other`, and `gentle`, `sad` or `unsure`. */
export interface Judgement {
  kind: string
  mood: string
}

/** `memory`, `tale`, `recipe` or `other`, and `gentle`, `sad` or `unsure`. A model may still say anything else. */
export interface Direction {
  kind: string
  mood: string
  scenes: unknown[]
}

export interface Suggestions {
  words: { word: number; meaning: string }[]
  /** Null when there is nothing to ask. */
  nextQuestion: string | null
}

export interface StillWorking {
  status: 'working'
}

/** Writes down neatly what somebody said, without every "um". No call waits: whoever asks decides when to look again. */
export interface DictationPort {
  startTidying(input: { audio: ReadableStream; language: Language }): Promise<{ jobId: string }>
  /** Only reads, so a letter isn't lost when saving it fails. `seconds` is how long the recording was, and its cost. */
  fetchLetter(jobId: string): Promise<StillWorking | { status: 'done'; text: string; seconds: number }>
  /** Once a letter is saved, or given up on. Safe to repeat. One that is still being written can't be deleted yet. */
  forgetLetter(jobId: string): Promise<StillWorking | { status: 'forgotten' }>
}

export interface PagesPort {
  /** Pictures of pages, already cleaned, in the order they are read. The same pages give the same job. */
  startReading(input: { pages: ArrayBuffer[]; language: Language }): Promise<{ jobId: string }>
  /**
   * Gives every word of all of them, or fails. What the writer may have crossed out is in `doubtful`, in order, and
   * not in the text, which can be empty when there is nothing else.
   */
  fetchReading(jobId: string): Promise<StillWorking | { status: 'done'; text: string; doubtful: string[] }>
}

export interface TranslationPort {
  /** For letters. A story stays with the reader who knows all of it. */
  translate(input: { text: string; from: Language; to: Language }): Promise<string>
}

declare const agreed: unique symbol
/** Proof that somebody lent their voice. Only `voiceConsent` in core/consent makes one, and a copy is refused. */
export interface VoiceConsent {
  readonly [agreed]: true
}

export interface CloneVoicePort {
  /** The sample is a WAV of 15 seconds or less. It goes with every request, and is never kept as a saved voice. */
  readAloud(input: {
    sample: ArrayBuffer
    text: string
    language: Language
    consent: VoiceConsent
  }): Promise<{ audio: ArrayBuffer; contentType: string }>
}

/** In paise, rounded up. */
export interface Prices {
  transcribePerMinute: number
  translatePerLine: number
  transliteratePerThousandCharacters: number
  readAloudPerThousandCharacters: number
  /** One reading of a whole story by the language model. */
  readStory: number
  judgeStory: number
  dictatePerMinute: number
  readPage: number
  translatePerThousandCharacters: number
  cloneVoicePerThousandCharacters: number
  /** One short thing said to the helper, as if it lasted as long as it may. */
  hearClip: number
  understand: number
}

export interface AiPorts {
  speech: SpeechPort
  voice: VoicePort
  spelling: SpellingPort
  story: StoryPort
  judge: JudgePort
  dictation: DictationPort
  pages: PagesPort
  translation: TranslationPort
  cloneVoice: CloneVoicePort
  /** Null when there is no voice helper. */
  helper: HelperPort | null
  prices: Prices
}

export interface TemporaryLink {
  url: string
  /** ISO 8601, in UTC. */
  expiresAt: string
}

export interface FilesPort {
  /**
   * For one file of this type and, unless `bytes` is null, exactly this size. It never replaces a file that is
   * already there.
   */
  uploadLink(input: { path: string; contentType: string; bytes: number | null }): Promise<TemporaryLink>
  playLink(path: string): Promise<TemporaryLink>
  exists(path: string): Promise<boolean>
  /** In bytes. Null when there is no such file. */
  size(path: string): Promise<number | null>
  /** All of it, or from one byte up to, but not including, another. */
  read(path: string, part?: { from: number; to: number }): Promise<ReadableStream<Uint8Array<ArrayBuffer>>>
  write(input: { path: string; content: ArrayBuffer; contentType: string }): Promise<void>
  /** For a file too big for memory. It appears whole or not at all: never when the stream breaks off, or lies about its size. */
  writeStream(input: {
    path: string
    content: ReadableStream<Uint8Array<ArrayBuffer>>
    contentType: string
    bytes: number
  }): Promise<void>
  remove(paths: string[]): Promise<void>
  /**
   * Every file there is, a page at a time. A page may be shorter than `limit`, and only an empty one is the end.
   * The order is always the same but otherwise unknown. `after` is the last path of the page before, even if that file
   * has been removed since.
   */
  list(page: { after?: string; limit: number }): Promise<StoredFile[]>
}

export interface StoredFile {
  path: string
  bytes: number
  /** ISO 8601, in UTC. */
  storedAt: string
}

/** An email that wasn't sent. Named after what went wrong, and never says to whom it was going. */
export class EmailFailed extends Error {
  /** `give_up` when the same email would be refused every time. */
  readonly next: 'give_up' | 'retry' | 'wait_for_allowance'

  constructor(name: string, next: EmailFailed['next']) {
    super(`An email was not sent (${name})`)
    this.name = name
    this.next = next
  }
}

export interface EmailPort {
  /** Of several with the same key, only the first is ever delivered. */
  send(input: { key: string; to: string; subject: string; text: string }): Promise<void>
}

export interface DatabasePort {
  query<Row>(sql: string, params?: readonly unknown[]): Promise<Row[]>
  /** Everything inside happens, or none of it does. */
  transaction<T>(work: (db: DatabasePort) => Promise<T>): Promise<T>
}

/**
 * Something that has to happen together with choosing a new password: `choose` does that, and gives back their email, or
 * null when there is no such login. `tx` is null where passwords are kept apart from our database.
 */
export type WhileChoosing = (
  chosen: { loginId: string; tx: DatabasePort | null },
  choose: () => Promise<string | null>,
) => Promise<boolean>

/**
 * Passwords go in here and are never stored, logged or returned. `address` is where the visitor is, so that whoever is
 * behind this can count tries for each visitor, and not all of them as ours. A given `tx` is for one that keeps
 * passwords in our own database.
 */
export interface SignInPort {
  /** Null when the email already has an account. */
  signUp(input: { email: string; password: string }): Promise<SignedIn | null>
  /** Null when the email and password don't match. Never says which was wrong. */
  signIn(input: { email: string; password: string }, address?: string): Promise<SignedIn | null>
  loginFor(sessionToken: string): Promise<{ loginId: string } | null>
  endSession(sessionToken: string): Promise<void>
  /**
   * For someone who has shown in another way who they are. We make the number of such a login, and the service behind this
   * may never have heard of it.
   */
  openSession(loginId: string): Promise<SignedIn>
  /** Every session of theirs, or every other one. */
  endSessions(loginId: string, but?: string): Promise<void>
  /** Null for someone without one. */
  emailOf(loginId: string): Promise<string | null>
  hasPassword(loginId: string): Promise<boolean>
  /** From now on they can sign in with these too, as the same login. False when the email has an account already. */
  addPassword(loginId: string, login: { email: string; password: string }, tx?: DatabasePort): Promise<boolean>
  /** Takes the place of the one they have. Null when they have none. Ends nothing by itself. */
  replacePassword(loginId: string, password: string, tx?: DatabasePort): Promise<string | null>
  /**
   * Asks someone who is signed in to show that it is really them. Gives back the email they sign in with, or null when
   * the password is wrong or they have none. Never says why, and opens no session.
   */
  prove(loginId: string, password: string, address?: string): Promise<{ email: string } | null>
  /** Ends its sessions too. Removing one that is gone already is fine. */
  removeLogin(loginId: string): Promise<void>
  /** Only for wiping everything. */
  removeEveryLogin(): Promise<void>
  sendPasswordReset(email: string): Promise<void>
  /** Also ends every other session. False when the token is no longer good. */
  finishPasswordReset(input: { token: string; password: string }, also?: WhileChoosing): Promise<boolean>
}

/** Something a phone is asked to sign, and the part of it that only this once is right. */
export interface AskedOfPhone {
  options: { challenge: string }
  challenge: string
}

/** Checks what phones sign. It remembers nothing, and says null to everything that isn't right, never why. */
export interface PasskeyPort {
  /** A phone keeps one passkey for each login on it. Those listed are on a phone of theirs already. */
  askForNew(input: { loginId: string; name: string; except: string[] }): Promise<AskedOfPhone>
  askForUse(): Promise<AskedOfPhone>
  /** What this answer says it was asked. Nothing about it is checked yet. */
  challengeOf(answer: NewPasskey | UsedPasskey): string | null
  checkNew(answer: NewPasskey, challenge: string): Promise<PublicPasskey | null>
  checkUse(answer: UsedPasskey, challenge: string, passkey: PublicPasskey): Promise<boolean>
}

/** The half of a passkey that opens nothing. */
export interface PublicPasskey {
  credentialId: string
  publicKey: string
}

export interface SignedIn {
  loginId: string
  sessionToken: string
}
