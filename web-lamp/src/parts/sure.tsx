import { useState } from 'react'

interface SureProps {
  open: string
  title: string
  text: string
  yes: string
  no: string
  lang: string | undefined
  isWorking: boolean
  act: () => void
  steps: { open: string; yes: string }
}

/** A button that asks once more, and says before what it does. */
export function Sure({ open, title, text, yes, no, lang, isWorking, act, steps }: SureProps) {
  const [isAsking, setIsAsking] = useState(false)
  const turn = () => {
    setIsAsking(!isAsking)
  }
  if (!isAsking) {
    return (
      <button className="word" onClick={turn} lang={lang} data-step={steps.open}>
        {open}
      </button>
    )
  }
  return (
    <div role="group" aria-label={title} className="plainly" lang={lang}>
      <b>{title}</b>
      <p>{text}</p>
      <button className="press" disabled={isWorking} onClick={act} data-step={steps.yes}>
        {yes}
      </button>
      <button className="word" onClick={turn}>
        {no}
      </button>
    </div>
  )
}
