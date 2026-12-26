import type { Child } from '@anvaya/shared'
import { useState } from 'react'
import { useHandOver } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { Link } from '../../../web-grey/src/router'

/** Before a parent gives the phone away, they know how they get it back. */
export function GiveThePhone({ child: { id, name } }: { child: Child }) {
  const [{ words: copy, langs }] = useLanguage()
  const [{ isBusy, trouble }, flow] = useHandOver(id)
  const [isAsking, setIsAsking] = useState(false)
  const ask = (asks: boolean) => () => {
    setIsAsking(asks)
  }
  if (!isAsking) {
    return (
      <button className="press" onClick={ask(true)} data-step="child.hand-over">
        {copy.view.give({ name })}
      </button>
    )
  }
  const { title, text, yes, no, ways } = copy.view.before
  return (
    <section className="plainly">
      <h2>{title({ name })}</h2>
      <p lang={langs.view.before.text}>{text({ name })}</p>
      <p role="alert" lang={trouble ? langs.view.trouble[trouble] : undefined}>
        {trouble && copy.view.trouble[trouble]}
      </p>
      {trouble === 'way_in_needed' ? (
        <Link to="/me/ways-in" className="press">
          {ways}
        </Link>
      ) : (
        <button className="press" disabled={isBusy} onClick={() => void flow.give()} data-step="view.open">
          {yes}
        </button>
      )}
      <button className="word" onClick={ask(false)}>
        {no}
      </button>
    </section>
  )
}
