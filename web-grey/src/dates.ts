import type { Happened } from '@anvaya/shared'

const midnight = (at: Date) => new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime()
const DAY_MS = 86_400_000

/** When something arrived, as short as it can be said: Today, Yesterday, Sat, 14 Dec, or Dec 2025. */
export function arrived(
  iso: string,
  words: { today: string; yesterday: string },
  tag: string,
  now = new Date(),
): string {
  const at = new Date(iso)
  const days = Math.round((midnight(now) - midnight(at)) / DAY_MS)
  if (days <= 0) return words.today
  if (days === 1) return words.yesterday
  const shown = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag, options).format(at)
  if (days < 7) return shown({ weekday: 'short' })
  return days < 300 ? shown({ day: 'numeric', month: 'short' }) : shown({ month: 'short', year: 'numeric' })
}

/** A day to come, such as Tuesday, 29 December, in the language of the sentence it goes into. */
export const onDay = (day: string) => (tag: string) => {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  const at = new Date(year, month - 1, date)
  return new Intl.DateTimeFormat(tag, { weekday: 'long', day: 'numeric', month: 'long' }).format(at)
}

/** A moment of today, such as 10:42, in the way of the language of the sentence it goes into. */
export const atTime = (iso: string) => (tag: string) =>
  new Intl.DateTimeFormat(tag, { hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

/** When something happened, only as exactly as anybody knows: 1974, June 1974, or 2 June 1974. */
export function happenedOn({ year, month, day }: Happened, tag: string, length: 'long' | 'short' = 'long'): string {
  if (month === undefined) return String(year)
  const at = new Date(2000, month - 1, day ?? 1)
  // JavaScript takes the year 74 for 1974, unless it is set like this.
  at.setFullYear(year, month - 1, day ?? 1)
  const known: Intl.DateTimeFormatOptions = { year: 'numeric', month: length }
  return new Intl.DateTimeFormat(tag, day === undefined ? known : { ...known, day: 'numeric' }).format(at)
}
