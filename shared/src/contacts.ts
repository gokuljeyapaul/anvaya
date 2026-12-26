import { z } from 'zod'
import data from './contacts.json'

const Line = z.strictObject({
  /** As people read them, the best one first. `callAddress` makes a link of one, and `digitByDigit` is for screen readers. */
  phones: z.array(z.string().regex(/^\+?\d+(-\d+)*$/)).min(1),
  sources: z.array(z.url()).min(1),
  /** The day a person last opened the sources and found it right. Null until somebody has. */
  checked: z.iso.date().nullable(),
})

const Helpline = Line.extend({
  /** The words about it are in each language's copy file, under this id. */
  id: z.string().regex(/^[a-z_]+$/),
  /** What it calls itself, in every language. */
  name: z.string().min(1),
  for: z.enum(['anyone', 'children']),
  free: z.boolean(),
  /** `limited`: its words have to say when. */
  hours: z.enum(['always', 'limited']),
})

/** Whom people can turn to. docs/INTERNATIONAL.md says how to add a country. */
export const Contacts = z.strictObject({
  /** Finds a helpline in most countries. Open it without a referrer. */
  helplineDirectory: z.url(),
  /** Null while there is none. Then say nothing, and never make one up. */
  abuse: z.email().nullable(),
  privacy: z.email().nullable(),
  /** By two letters, such as IN. */
  countries: z.record(
    z.string().regex(/^[A-Z]{2}$/),
    z.strictObject({ emergency: Line, helplines: z.array(Helpline) }),
  ),
})

/**
 * They come with the app and not from the backend, so they are there without a connection, and nobody can tell from a
 * request who was shown them.
 */
export const CONTACTS = Contacts.parse(data)

/** What is shown until somebody can choose their country. Never guess it. */
export const HOME_COUNTRY = 'IN'

/** `name` is null for the emergency number, because that has another word in each language. */
export type LineToCall = Pick<z.infer<typeof Line>, 'phones'> & { id: string; name: string | null }

/**
 * In the order to show them. None without a country, or in one we know nothing about: then there is only the directory.
 * `forChild` is true for something of a child's, and in a child's profile.
 */
export function helplinesFor(country: string | null, forChild: boolean): LineToCall[] {
  const here = new Map(Object.entries(CONTACTS.countries)).get(country ?? '')
  if (!here) return []
  const forWhom = (who: 'anyone' | 'children') => here.helplines.filter((line) => line.for === who)
  const emergency = { ...here.emergency, id: 'emergency', name: null }
  return [...(forChild ? forWhom('children') : []), ...forWhom('anyone'), emergency]
}

export const callAddress = (phone: string): string => `tel:${phone.replaceAll('-', '')}`

/** Otherwise a number is read as "fourteen thousand four hundred and sixteen". */
export const digitByDigit = (phone: string): string => phone.replaceAll(/\d(?=\d)/g, '$& ').replaceAll('-', ', ')
