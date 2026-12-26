import { useEffect, useRef } from 'react'

const waiting = new Set<() => void>()

/** Somebody has just signed in again. Everything on the screen that waited for it opens. */
export function isBackIn(): void {
  for (const open of [...waiting]) open()
}

/** A list and what was opened from it both wait, and only one of them asks. */
export function useBackIn(isWaiting: boolean, open: () => void): void {
  const latest = useRef(open)
  useEffect(() => {
    latest.current = open
  })
  useEffect(() => {
    if (!isWaiting) return
    const opens = () => {
      latest.current()
    }
    waiting.add(opens)
    return () => {
      waiting.delete(opens)
    }
  }, [isWaiting])
}
