import type { AgeBand } from '@anvaya/shared'
import type { ReactNode } from 'react'
import type { AboutChild, ChildTrouble } from '../../../web/src/flows'
import { useLanguage, useWords } from '../copy'
import { Choice, Field } from './fields'

const AGES = ['0-3', '4-6', '7-9', '10-12'] as const satisfies readonly AgeBand[]

interface ChildFieldsProps {
  about: AboutChild
  change: (about: AboutChild) => void
  send: () => void
  children: ReactNode
}

/** A nickname and an age group, and nothing else. */
export function ChildFields({ about, change, send, children }: ChildFieldsProps) {
  const [{ words: copy, langs }] = useLanguage()
  const options = AGES.map((value) => ({ value, name: copy.children.ages[value] }))
  return (
    <form
      className="stack roomy"
      onSubmit={(event) => {
        event.preventDefault()
        send()
      }}
    >
      <div className="stack tight">
        <Field
          label={copy.children.name}
          required
          autoComplete="off"
          maxLength={100}
          value={about.name}
          change={(name) => {
            change({ ...about, name })
          }}
          step="child.name"
        />
        <span className="small soft" lang={langs.children.nameHint}>
          {copy.children.nameHint}
        </span>
      </div>
      <Choice
        label={copy.children.age}
        value={about.ageBand}
        options={options}
        change={(ageBand) => {
          change({ ...about, ageBand })
        }}
        step="child.age"
      />
      {children}
    </form>
  )
}

export function ChildTroubleNote({ why }: { why: ChildTrouble | null }) {
  const [{ langs }] = useLanguage()
  const copy = useWords()
  return (
    <p role="alert" lang={why ? langs.children.trouble[why] : undefined}>
      {why && copy.children.trouble[why]}
    </p>
  )
}
