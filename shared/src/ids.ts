import { z } from 'zod'

/** Each id has its own type, so a turn id can never be passed where a circle id belongs. */
export const PersonId = z.uuid().brand<'PersonId'>()
export const CircleId = z.uuid().brand<'CircleId'>()
export const ThreadId = z.uuid().brand<'ThreadId'>()
export const TurnId = z.uuid().brand<'TurnId'>()
export const WordId = z.uuid().brand<'WordId'>()
export const InvitationId = z.uuid().brand<'InvitationId'>()
export const MediaId = z.uuid().brand<'MediaId'>()
export const PostId = z.uuid().brand<'PostId'>()
export const LetterId = z.uuid().brand<'LetterId'>()
export const LetterDraftId = z.uuid().brand<'LetterDraftId'>()
export const MemoryId = z.uuid().brand<'MemoryId'>()
export const ReadingId = z.uuid().brand<'ReadingId'>()
/** A post's, a letter's, a memory's or a turn's. */
export const EntryId = z.uuid().brand<'EntryId'>()
export const HelperConversationId = z.uuid().brand<'HelperConversationId'>()
/** One message that waits for a yes. */
export const PendingId = z.uuid().brand<'PendingId'>()
export const PasskeyId = z.uuid().brand<'PasskeyId'>()
export const ChildId = z.uuid().brand<'ChildId'>()
export const ReportId = z.uuid().brand<'ReportId'>()
export const AdminCaseId = z.uuid().brand<'AdminCaseId'>()
export const AudioId = z.uuid().brand<'AudioId'>()

export type PersonId = z.infer<typeof PersonId>
export type CircleId = z.infer<typeof CircleId>
export type ThreadId = z.infer<typeof ThreadId>
export type TurnId = z.infer<typeof TurnId>
export type WordId = z.infer<typeof WordId>
export type InvitationId = z.infer<typeof InvitationId>
export type MediaId = z.infer<typeof MediaId>
export type PostId = z.infer<typeof PostId>
export type LetterId = z.infer<typeof LetterId>
export type LetterDraftId = z.infer<typeof LetterDraftId>
export type MemoryId = z.infer<typeof MemoryId>
export type ReadingId = z.infer<typeof ReadingId>
export type EntryId = z.infer<typeof EntryId>
export type HelperConversationId = z.infer<typeof HelperConversationId>
export type PendingId = z.infer<typeof PendingId>
export type PasskeyId = z.infer<typeof PasskeyId>
export type ChildId = z.infer<typeof ChildId>
export type ReportId = z.infer<typeof ReportId>
export type AdminCaseId = z.infer<typeof AdminCaseId>
export type AudioId = z.infer<typeof AudioId>
