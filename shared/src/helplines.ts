/** Whom somebody can call. The owner agreed to these on 26 December 2026, and docs/SAFETY.md has their sources. */
export interface Helpline {
  id: 'tele_manas' | 'emergency' | 'childline'
  name: string
  /** As people read it. `callAddress` makes a link of it, and `digitByDigit` is for screen readers. */
  phone: string
  /** Another number of the same helpline. */
  orPhone?: string
  /** All of them for now. Never guess where somebody is: show these, and `HELP_ABROAD` beneath them. */
  country: 'IN'
  onlyForChildren: boolean
  /** Left out where our sources don't say so. */
  freeDayAndNight?: true
}

/**
 * The one place for these numbers. They come with the app instead of from the backend, so they are there without a
 * connection, and nobody can tell from a request who was shown them.
 */
export const HELPLINES: readonly Helpline[] = [
  { id: 'childline', name: 'Childline', phone: '1098', country: 'IN', onlyForChildren: true, freeDayAndNight: true },
  {
    ...{ id: 'tele_manas', name: 'Tele-MANAS', phone: '14416', orPhone: '1800-891-4416' },
    ...{ country: 'IN', onlyForChildren: false, freeDayAndNight: true },
  },
  { id: 'emergency', name: 'Emergency', phone: '112', country: 'IN', onlyForChildren: false },
]

/** Finds a helpline in most countries. Open it without a referrer. */
export const HELP_ABROAD = 'https://findahelpline.com'

/** In the order to show them. `forChild` is true for something of a child's, and in a child's profile. */
export const helplinesFor = (forChild: boolean): readonly Helpline[] =>
  HELPLINES.filter(({ onlyForChildren }) => forChild || !onlyForChildren)

export const callAddress = (phone: string): string => `tel:${phone.replaceAll('-', '')}`

/** Otherwise 14416 is read as "fourteen thousand four hundred and sixteen". */
export const digitByDigit = (phone: string): string => phone.replaceAll(/\d(?=\d)/g, '$& ').replaceAll('-', ', ')
