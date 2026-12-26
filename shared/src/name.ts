import { z } from 'zod'

/** A database can't keep this one character. */
export const canBeKept = (text: string) => !text.includes('\0')

export const Name = z.string().trim().min(1).max(80).refine(canBeKept)
/**
 * A name somebody chooses now, for a person or a circle. It goes into emails, so it can't lead anywhere or begin a new
 * line. Older ones are still shown as `Name`.
 */
export const NewName = Name.refine((name) => !/:\/\/|www\.|[\p{Cc}\u2028\u2029]/iu.test(name))
