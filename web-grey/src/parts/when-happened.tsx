import { Happened } from '@anvaya/shared'
import { useState } from 'react'
import { useLanguage } from '../copy'
import { Choice, Field } from './fields'

const monthsIn = (tag: string) =>
  Array.from({ length: 12 }, (_, n) => ({
    value: String(n + 1),
    name: new Intl.DateTimeFormat(tag, { month: 'long' }).format(new Date(2000, n)),
  }))
const DAYS = Array.from({ length: 31 }, (_, n) => ({ value: String(n + 1), name: String(n + 1) }))

/** As exactly as anybody knows: a year, and then a month and a day if there is one. Null while no year is written. */
export function WhenHappened({ was, change }: { was: Happened | null; change: (to: Happened | null) => void }) {
  const [{ words: copy, tag }] = useLanguage()
  const [parts, setParts] = useState(() => asParts(was))
  const notKnown = { value: '', name: copy.post.notKnown }
  const read = asHappened(parts)
  const set = (next: typeof parts) => {
    const clean = { ...next, day: next.month === '' ? '' : next.day }
    setParts(clean)
    change(asHappened(clean))
  }
  return (
    <div className="col">
      <span className="small soft">{copy.post.happened}</span>
      <Field
        label={copy.post.year}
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
          label={copy.post.month}
          value={parts.month}
          options={[notKnown, ...monthsIn(tag)]}
          change={(month) => {
            set({ ...parts, month })
          }}
        />
      )}
      {parts.month !== '' && (
        <Choice
          label={copy.post.dayOfMonth}
          value={parts.day}
          options={[notKnown, ...DAYS]}
          change={(day) => {
            set({ ...parts, day })
          }}
        />
      )}
      <p role="alert">{parts.year !== '' && read === null && copy.post.noDay}</p>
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
