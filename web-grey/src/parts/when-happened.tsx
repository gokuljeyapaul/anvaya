import { Happened } from '@anvaya/shared'
import { useState } from 'react'
import { en } from '../copy/en'
import { Choice, Field } from './fields'

const MONTHS = Array.from({ length: 12 }, (_, n) => ({
  value: String(n + 1),
  name: new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(new Date(2000, n)),
}))
const DAYS = Array.from({ length: 31 }, (_, n) => ({ value: String(n + 1), name: String(n + 1) }))
const NOT_KNOWN = { value: '', name: en.post.notKnown }

/** As exactly as anybody knows: a year, and then a month and a day if there is one. Null while no year is written. */
export function WhenHappened({ was, change }: { was: Happened | null; change: (to: Happened | null) => void }) {
  const [parts, setParts] = useState(() => asParts(was))
  const read = asHappened(parts)
  const set = (next: typeof parts) => {
    const clean = { ...next, day: next.month === '' ? '' : next.day }
    setParts(clean)
    change(asHappened(clean))
  }
  return (
    <div className="col">
      <span className="small soft">{en.post.happened}</span>
      <Field
        label={en.post.year}
        inputMode="numeric"
        maxLength={4}
        value={parts.year}
        change={(year) => {
          set({ ...parts, year: year.replaceAll(/\D/g, '') })
        }}
        step="post.year"
      />
      {parts.year !== '' && (
        <Choice
          label={en.post.month}
          value={parts.month}
          options={[NOT_KNOWN, ...MONTHS]}
          change={(month) => {
            set({ ...parts, month })
          }}
        />
      )}
      {parts.month !== '' && (
        <Choice
          label={en.post.dayOfMonth}
          value={parts.day}
          options={[NOT_KNOWN, ...DAYS]}
          change={(day) => {
            set({ ...parts, day })
          }}
        />
      )}
      <p role="alert">{parts.year !== '' && read === null && en.post.noDay}</p>
    </div>
  )
}

function asParts(was: Happened | null) {
  const { year = '', month = '', day = '' } = was ?? {}
  return { year: String(year), month: String(month), day: String(day) }
}

function asHappened({ year, month, day }: { year: string; month: string; day: string }): Happened | null {
  const known = { year: Number(year), ...(month && { month: Number(month) }), ...(day && { day: Number(day) }) }
  const read = Happened.safeParse(known)
  return read.success ? read.data : null
}
