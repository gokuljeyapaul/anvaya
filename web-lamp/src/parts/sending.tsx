import { useEffect, useRef, useState } from 'react'
import { useWords } from '../copy'
import { goTo, Link } from '../../../web-grey/src/router'

const LONG_MS = 8000
const KEY = 'anvaya.on-its-way-to'

/** Files are cleaned before they go, which can take two minutes. So it says that nothing is stuck. */
export function StillSending() {
  const copy = useWords()
  const [isLong, setIsLong] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLong(true)
    }, LONG_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [])
  return (
    <p className="soft" role="status">
      {isLong && copy.post.stillSending}
    </p>
  )
}

/** What they sent first did arrive. */
export function SeeSent({ to }: { to: string }) {
  const copy = useWords()
  return (
    <Link to={to} className="press" data-step="sent.see">
      {copy.post.seeSent}
    </Link>
  )
}

/**
 * When the page was closed before an answer came, it may have arrived. So the next time they see `place` first, where it
 * would be, and not an empty field. Only this tab knows, and only until then. For the screen that stays once it went.
 */
export function useLeftWhileSending(isSending: boolean, place: string): void {
  const wasSending = useRef(false)
  useEffect(() => {
    const left = sessionStorage.getItem(KEY)
    if (isSending) sessionStorage.setItem(KEY, place)
    else sessionStorage.removeItem(KEY)
    if (left !== null && !isSending && !wasSending.current) goTo(left, { instead: true })
    wasSending.current = isSending
  }, [isSending, place])
}
