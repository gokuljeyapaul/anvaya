import type { Happened } from '@anvaya/shared'

const midnight = (at: Date) => new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime()
const DAY_MS = 86_400_000

/** When something arrived, as short as it can be said: Today, Yesterday, Sat, 14 Dec, or Dec 2025. */
export function arrived(iso: string, words: { today: string; yesterday: string }, now = new Date()): string {
  const at = new Date(iso)
  const days = Math.round((midnight(now) - midnight(at)) / DAY_MS)
  if (days <= 0) return words.today
  if (days === 1) return words.yesterday
  const shown = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', options).format(at)
  if (days < 7) return shown({ weekday: 'short' })
  return days < 300 ? shown({ day: 'numeric', month: 'short' }) : shown({ month: 'short', year: 'numeric' })
}

/** A day to come, such as Tuesday 29 December. */
export function onDay(day: string): string {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  const at = new Date(year, month - 1, date)
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(at)
}

/** When something happened, only as exactly as anybody knows: 1974, June 1974, or 2 June 1974. */
export function happenedOn({ year, month, day }: Happened): string {
  if (month === undefined) return String(year)
  const at = new Date(2000, month - 1, day ?? 1)
  const name = new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(at)
  return `${day === undefined ? '' : `${String(day)} `}${name} ${String(year)}`
}
