import { z } from 'zod'

/** For the database an id in capitals is the same id, so here too. */
const uuid = () => z.uuid().toLowerCase()

/** Each id has its own type, so a turn id can never be passed where a circle id belongs. */
export const PersonId = uuid().brand<'PersonId'>()
export const CircleId = uuid().brand<'CircleId'>()
export const ThreadId = uuid().brand<'ThreadId'>()
/** Shared by every thread that belongs to one question. It opens nothing by itself, and says nothing about any of them. */
export const GatheringId = uuid().brand<'GatheringId'>()
export const TurnId = uuid().brand<'TurnId'>()
export const TagId = uuid().brand<'TagId'>()
export const WordId = uuid().brand<'WordId'>()
export const InvitationId = uuid().brand<'InvitationId'>()
export const MediaId = uuid().brand<'MediaId'>()
export const PostId = uuid().brand<'PostId'>()
export const LetterId = uuid().brand<'LetterId'>()
export const LetterDraftId = uuid().brand<'LetterDraftId'>()
export const MemoryId = uuid().brand<'MemoryId'>()
export const ReadingId = uuid().brand<'ReadingId'>()
/** A post's, a letter's, a memory's or a gathering's. */
export const EntryId = uuid().brand<'EntryId'>()
export const HelperConversationId = uuid().brand<'HelperConversationId'>()
/** One message that waits for a yes. */
export const PendingId = uuid().brand<'PendingId'>()
export const PasskeyId = uuid().brand<'PasskeyId'>()
export const ChildId = uuid().brand<'ChildId'>()
export const ReportId = uuid().brand<'ReportId'>()
/** Made up by a phone, once for each thing that somebody sends. */
export const SendId = uuid().brand<'SendId'>()
export const AdminCaseId = uuid().brand<'AdminCaseId'>()
export const AudioId = uuid().brand<'AudioId'>()

export type SendId = z.infer<typeof SendId>
export type PersonId = z.infer<typeof PersonId>
export type CircleId = z.infer<typeof CircleId>
export type ThreadId = z.infer<typeof ThreadId>
export type GatheringId = z.infer<typeof GatheringId>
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
