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
  return linesIn(country, forChild ? ['children', 'anyone'] : ['anyone'])
}

/** For whoever looks for help by themselves, whoever they are. */
export const everyHelpline = (country: string | null): LineToCall[] => linesIn(country, ['anyone', 'children'])

/**
 * For the small card. `first` stays in sight, with one number each: the first helpline, and the emergency number.
 * `more` is folded away. A line without a number there has it in sight already, and only says what it is for.
 */
export function helpFor(country: string | null, forChild: boolean): { first: LineToCall[]; more: LineToCall[] } {
  const lines = helplinesFor(country, forChild).map(({ id, name, phones }) => ({ id, name, phones }))
  const isFirst = (line: LineToCall) => line === lines[0] || line === lines.at(-1)
  return {
    first: lines.filter(isFirst).map((line) => ({ ...line, phones: line.phones.slice(0, 1) })),
    more: lines.map((line) => (isFirst(line) ? { ...line, phones: line.phones.slice(1) } : line)),
  }
}

function linesIn(country: string | null, forWhom: ('anyone' | 'children')[]): LineToCall[] {
  const here = new Map(Object.entries(CONTACTS.countries)).get(country ?? '')
  if (!here) return []
  const helplines = forWhom.flatMap((who) => here.helplines.filter((line) => line.for === who))
  return [...helplines, { ...here.emergency, id: 'emergency', name: null }]
}

export const callAddress = (phone: string): string => `tel:${phone.replaceAll('-', '')}`

/** Otherwise a number is read as "fourteen thousand four hundred and sixteen". */
export const digitByDigit = (phone: string): string => phone.replaceAll(/\d(?=\d)/g, '$& ').replaceAll('-', ', ')
