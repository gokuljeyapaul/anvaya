import { useState, useSyncExternalStore } from 'react'

const ROOM = window.matchMedia('(min-width: 75em)')
const watch = (changed: () => void) => {
  ROOM.addEventListener('change', changed)
  return () => {
    ROOM.removeEventListener('change', changed)
  }
}

export const hasRoom = () => ROOM.matches

const LIST = /^\/(circles\/[^/]+|me\/timeline)$/
const ONE_OF_IT = /^\/(threads|posts|letters|memories)\/[^/]+$/

/**
 * The address of the timeline that belongs on the screen now, or null. Where there is room, a thing keeps the timeline
 * beside it that it was opened from. Somebody who came to it another way sees it alone, for nothing says which one it was.
 */
export function useWasOpened(pathname: string): string | null {
  const isWide = useSyncExternalStore(watch, hasRoom)
  const [last, setLast] = useState<string | null>(null)
  const list = LIST.test(pathname) ? pathname : ONE_OF_IT.test(pathname) ? last : null
  if (list !== last) setLast(list)
  return list === pathname || isWide ? list : null
}
