import type { Language } from '@anvaya/shared'
import type { ComponentProps, ReactNode } from 'react'
import { useLanguage } from '../copy'
import { languagesIn } from '../languages'

function Labelled({ label, hint, children }: { label: string; hint?: string | undefined; children: ReactNode }) {
  return (
    <label className="col tight">
      <span className="small soft">{label}</span>
      {children}
      {hint && <span className="small soft">{hint}</span>}
    </label>
  )
}

interface FieldProps extends Omit<ComponentProps<'input'>, 'onChange' | 'value' | 'className'> {
  label: string
  hint?: string
  value: string
  change: (value: string) => void
  step?: string
}

export function Field({ label, hint, change, step, ...rest }: FieldProps) {
  return (
    <Labelled label={label} hint={hint}>
      <input
        className="field"
        {...rest}
        onChange={({ target }) => {
          change(target.value)
        }}
        data-step={step}
      />
    </Labelled>
  )
}

interface ChoiceProps<T extends string> {
  label: string
  value: T
  options: { value: T; name: string }[]
  change: (value: T) => void
  step?: string
}

export function Choice<T extends string>({ label, value, options, change, step }: ChoiceProps<T>) {
  return (
    <Labelled label={label}>
      <select
        className="field"
        value={value}
        onChange={({ target }) => {
          change(target.value as T)
        }}
        data-step={step}
      >
        {options.map(({ value: one, name }) => (
          <option key={one} value={one}>
            {name}
          </option>
        ))}
      </select>
    </Labelled>
  )
}

export function LanguageChoice(props: Omit<ChoiceProps<Language>, 'options'>) {
  const [{ tag }] = useLanguage()
  return <Choice {...props} options={languagesIn(tag)} />
}
