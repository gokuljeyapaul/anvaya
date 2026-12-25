import type { ReactNode } from 'react'
import { en } from '../../copy/en'

interface EmptyProps {
  heading?: string
  body?: string
  action?: ReactNode
}

export function Empty({ heading = en.states.empty, body = en.states.emptyBody, action }: EmptyProps) {
  return (
    <div className="state">
      <p className="state-heading">{heading}</p>
      <p className="state-body">{body}</p>
      {action}
    </div>
  )
}
