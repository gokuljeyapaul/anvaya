import { z } from 'zod'
import { ChildId, CircleId, InvitationId, MediaId, PersonId, ThreadId, TurnId, WordId } from './ids'
import { canBeKept, Name } from './name'
import { Check } from './safety'
import { MemberTag } from './tag'
import type { ErrorCode } from './errors'
import { Scene, Transcript } from './story'

export { canBeKept, Name, NewName } from './name'

export const Language = z.enum([
  'as-IN',
  'bn-IN',
  'brx-IN',
  'doi-IN',
  'en-IN',
  'gu-IN',
  'hi-IN',
  'kn-IN',
  'kok-IN',
  'ks-IN',
  'mai-IN',
  'ml-IN',
  'mni-IN',
  'mr-IN',
  'ne-IN',
  'od-IN',
  'pa-IN',
  'sa-IN',
  'sat-IN',
  'sd-IN',
  'ta-IN',
  'te-IN',
  'ur-IN',
])
export type Language = z.infer<typeof Language>

/** What somebody calls a memory or a conversation. */
export const Title = z.string().trim().min(1).max(200).refine(canBeKept)
export const Email = z.email().max(254).toLowerCase()

/** More than anybody types. It is here only so that nothing endless is looked at. */
const PASSWORD_MAX = 1000
/** What is behind our sign-in looks at no more of a password than this. */
const PASSWORD_MAX_BYTES = 72
export const isTooLong = (password: string) => new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES
/** One that somebody types to come in, or to show who they are. */
export const TypedPassword = z.string().min(1).max(PASSWORD_MAX)
/** One that somebody chooses. */
export const Password = z
  .string()
  .min(10)
  .max(PASSWORD_MAX)
  .refine((password) => !isTooLong(password), { params: { refusal: 'password_too_long' satisfies ErrorCode } })
export const Timestamp = z.iso.datetime()

export const AudioContentType = z.enum(['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav'])
export type AudioContentType = z.infer<typeof AudioContentType>

export const Person = z.object({ id: PersonId, name: Name, language: Language, joined: z.boolean() })
export type Person = z.infer<typeof Person>

/** Somebody, wherever they are named, also after they have left. Without a name once they have closed their account. */
export const Named = z.object({ personId: PersonId, name: Name.nullable() })
export type Named = z.infer<typeof Named>

/** Whom an adult made something for. The id is only there for that adult. */
export const ForChild = z.object({ name: Name, childId: ChildId.optional() })
export type ForChild = z.infer<typeof ForChild>

/** As its owner typed it. The country is two letters, such as DE. */
export const City = z.object({
  name: Name,
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/),
})
export type City = z.infer<typeof City>

/** A place, such as Europe/Berlin. A number like +01:00 would be an hour wrong for half the year. */
export const TimeZone = z.string().refine((zone) => /^[a-z]/i.test(zone) && isKnownTimeZone(zone))

function isKnownTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone })
    return true
  } catch {
    return false
  }
}

/** Only its owner sees all of it. */
export const Profile = Person.extend({
  city: City.nullable(),
  timeZone: TimeZone.nullable(),
  pictureId: MediaId.nullable(),
  /** Of their name and picture. Others go on seeing the ones from before. */
  check: Check.optional(),
  /**
   * An admin had closed their account, and opened it again in the last 30 days. Everybody was signed out. Ask them to look
   * at their ways in, because somebody else may have added one. Only they read this.
   */
  openedAgainAt: Timestamp.optional(),
})
export type Profile = z.infer<typeof Profile>

/** A core member runs the circle: they invite, remove and choose other core members. */
export const Role = z.enum(['core', 'member'])
export type Role = z.infer<typeof Role>

export const Member = Person.extend({
  role: Role,
  city: City.nullable(),
  pictureId: MediaId.nullable(),
  /** What the person asking calls them, such as "Appa". */
  callName: Name.nullable(),
  /** Whose invitation they joined with. Null for someone who hasn't, or whose inviter isn't in the circle any more. */
  invitedBy: Named.nullable(),
  /**
   * Whether the person asking has said that this is really them. Null when there is nothing to say: only someone who was
   * here before they joined could be somebody else. `invited` is for whoever invited them and hasn't said it yet: what
   * is private between the two is open, but a copied voice isn't.
   */
  confirmed: z.enum(['invited', 'waiting', 'yes', 'no']).nullable(),
  /** Who they say they are in this circle. Everybody in it sees the same, and nobody sees it in another one. */
  tag: MemberTag.nullable(),
})
export type Member = z.infer<typeof Member>

/** Somebody who has been asked to join and hasn't answered. Never says what the link is. */
export const Invited = z.object({
  id: InvitationId,
  name: Name,
  /** Null once they have closed their account. */
  invitedBy: Named.nullable(),
  expiresAt: Timestamp,
  /** Only for whoever invited them. Null for everybody else, and when there is none. */
  email: z.string().nullable(),
})
export type Invited = z.infer<typeof Invited>

/** What somebody last said about AI, and about lending their voice. */
export const Consent = z.object({
  kind: z.enum(['ai_processing', 'voice_cloning']),
  granted: z.boolean(),
  changedAt: Timestamp,
})
export type Consent = z.infer<typeof Consent>

export const Circle = z.object({
  id: CircleId,
  name: Name,
  members: z.array(Member),
  /** No child can be allowed in it. */
  withoutChildren: z.boolean(),
  /** Of its name, for whoever chose it. Others go on seeing the one from before. */
  check: Check.optional(),
})
export type Circle = z.infer<typeof Circle>

/** A page is a photo of something handwritten. A voice sample is recorded only to be copied. */
export const MediaKind = z.enum(['voice', 'picture', 'video', 'page', 'voice_sample'])
export type MediaKind = z.infer<typeof MediaKind>

/** `waiting` until it has arrived and we have looked at it. */
export const Media = z.object({
  id: MediaId,
  kind: MediaKind,
  contentType: z.string(),
  bytes: z.int().min(0),
  status: z.enum(['waiting', 'ready', 'refused']),
})
export type Media = z.infer<typeof Media>

/**
 * Set apart from the original, because it is made by AI and can fail or be remade. Null when nobody allowed it.
 * Reading aloud shows here only for whoever it was made for. So something typed has none for anybody else.
 */
export const Understanding = z.object({
  /**
   * With `too_long`, the recording is longer than half an hour, and with `unknown_length` we can't tell. It plays, and
   * AI does nothing with it.
   */
  status: z.enum(['waiting', 'ready', 'failed', 'daily_limit', 'too_long', 'unknown_length']),
  transcript: Transcript.nullable(),
  translation: z.array(z.object({ fromWord: z.int().min(0), toWord: z.int().min(0), text: z.string() })),
  wordsWorthKeeping: z.array(z.object({ word: z.int().min(0), meaning: z.string(), spelling: z.string() })),
  nextQuestion: z.string().nullable(),
})
export type Understanding = z.infer<typeof Understanding>

/** Made by AI: say so. The words in the language of whoever they were for, and the sound of them. */
export const ReadAloud = z.object({ text: z.string(), url: z.url(), expiresAt: Timestamp })
export type ReadAloud = z.infer<typeof ReadAloud>

export const Turn = z.object({
  id: TurnId,
  threadId: ThreadId,
  author: Named,
  kind: z.enum(['question', 'story', 'reply']),
  /** Of a question that its author asked for a child of theirs. Left out once the profile has gone. */
  forChild: ForChild.optional(),
  text: z.string().nullable(),
  hasAudio: z.boolean(),
  speakerConfirmed: z.boolean(),
  understanding: Understanding.nullable(),
  /** Of something typed, or of a spoken question. Only for the one it was said to, and null until it is made. */
  readAloud: ReadAloud.nullable(),
  createdAt: Timestamp,
  /** Until when whoever asked it can still stop it, because it is for a child. Nobody else knows of it before. */
  opensAt: Timestamp.optional(),
  /**
   * For whoever asked it alone: it was for a child who was kept out of this circle since. Nobody else can open it any
   * more, so it can't be handed over either, only asked anew.
   */
  isKeptBack: z.literal(true).optional(),
  check: Check.optional(),
})
export type Turn = z.infer<typeof Turn>

export const Thread = z.object({
  id: ThreadId,
  circleId: CircleId,
  askedBy: Named,
  /** On a side, whoever added it. */
  teller: Named,
  /** Which thread this is a side of. Left out when it is none, or when they may hear nothing there. */
  sideOf: ThreadId.optional(),
  turns: z.array(Turn),
  /** Left out when it has none. */
  title: z.string().optional(),
  /** Of its title, and what `renameThread` has to be given back. Left out for everyone but the two talking. */
  changedAt: Timestamp.optional(),
  /** Of its title, for whoever gave it. The others go on seeing the one from before. */
  check: Check.optional(),
})
export type Thread = z.infer<typeof Thread>

/** A question in a list. `seeThread` opens it, with everything said in it. */
export const ThreadCard = z.object({
  id: ThreadId,
  circleId: CircleId,
  askedBy: Named,
  teller: Named,
  askedAt: Timestamp,
  /** Left out when it has none. */
  title: z.string().optional(),
  /** Null when it was only spoken. */
  question: z.string().nullable(),
  /** The child it was asked for. */
  forChild: ForChild.optional(),
  /** The question in the teller's language. Null for everybody else, and until it is made. */
  readAloud: ReadAloud.nullable(),
  /** No story yet, as far as the person looking may know, and nobody else was asked instead. */
  waiting: z.boolean(),
  /** Until when whoever asked it can still stop it, because it is for a child. Nobody else knows of it before. */
  opensAt: Timestamp.optional(),
  /** Of its question, for whoever asked it. */
  check: Check.optional(),
})
export type ThreadCard = z.infer<typeof ThreadCard>

export const KeptWord = z.object({
  id: WordId,
  turnId: TurnId,
  text: z.string(),
  meaning: z.string().nullable(),
  startMs: z.int().min(0),
  endMs: z.int().min(0),
  /** Whether the person looking keeps it, alone or with others. */
  mine: z.boolean(),
})
export type KeptWord = z.infer<typeof KeptWord>

/** Only the person who asked ever sees `preview`, or a scene that isn't `kept`. */
export const Show = z.object({
  status: z.enum(['not_offered', 'waiting', 'preview', 'approved', 'off']),
  scenes: z.array(Scene.extend({ kept: z.boolean() })),
})
export type Show = z.infer<typeof Show>

export const NewsItem = z.object({
  kind: z.enum(['question', 'story', 'reply']),
  circleId: CircleId,
  circleName: Name,
  threadId: ThreadId,
  /** As on a thread. */
  sideOf: ThreadId.optional(),
  turnId: TurnId,
  /** By the name this person calls them, such as "Appa". */
  from: Named,
  /** Of a question that they asked for a child of theirs. */
  forChild: ForChild.optional(),
  /** When it reached the person looking, as on their timeline. */
  arrivedAt: Timestamp,
})
export type NewsItem = z.infer<typeof NewsItem>
