import { z } from 'zod'
import { ChildId, PersonId, TagId } from './ids'
import { Name, NewName } from './name'
import { Check } from './safety'

/** What somebody is to somebody else. Screens translate it. New ones may be added, so show an unknown one as `other`. */
export const What = z.enum([
  'mum',
  'dad',
  'grandmother',
  'grandfather',
  'aunt',
  'uncle',
  'brother',
  'sister',
  'cousin',
  'husband',
  'wife',
  'son',
  'daughter',
  'friend',
  'colleague',
  'other',
])
export type What = z.infer<typeof What>

/** Their own words, such as "Chotu". They are checked first, like a name. */
const LONGEST_WORDS = 40
const Words = NewName.max(LONGEST_WORDS)

/**
 * What somebody says of themselves in one circle: a few words, or two parts, as in "Meera's" and "dad". `of` is null
 * when it is nobody's. The parts are kept as they were said, and nothing is ever worked out from them.
 */
export const NewTag = z.union([
  z.strictObject({ words: Words }),
  z.strictObject({
    of: z
      .discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal('member'), id: PersonId }),
        z.strictObject({ kind: z.literal('child'), id: ChildId }),
      ])
      .nullable(),
    what: What,
  }),
])
export type NewTag = z.infer<typeof NewTag>

/** As everybody in that circle sees it. */
export const MemberTag = z.union([
  z.object({
    /** To report it with. */
    id: TagId,
    words: Name,
    /** For whoever wrote them. Others go on seeing what was there before. */
    check: Check.optional(),
  }),
  z.object({
    id: TagId,
    of: z
      .discriminatedUnion('kind', [
        z.object({ kind: z.literal('member'), id: PersonId, name: Name.nullable() }),
        z.object({ kind: z.literal('child'), id: ChildId, name: Name }),
      ])
      .nullable(),
    what: What,
  }),
])
export type MemberTag = z.infer<typeof MemberTag>

/** One's own in one circle, and what whoever invited them suggested. Nobody else sees a suggestion. */
export const MyTag = z.object({
  /** Which member of the circle whoever asks is. */
  me: PersonId,
  tag: MemberTag.nullable(),
  suggested: MemberTag.nullable(),
})
export type MyTag = z.infer<typeof MyTag>
