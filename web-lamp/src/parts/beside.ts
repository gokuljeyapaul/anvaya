import { useState } from 'react'

const ROOM = window.matchMedia('(min-width: 75em)')
export const hasRoom = () => ROOM.matches

const LIST = /^\/(circles\/[^/]+|me\/timeline)$/
const ONE_OF_IT = /^\/(threads|posts|letters|memories)\/[^/]+$/

/**
 * The address of the timeline that belongs on the screen now, or null. Where there is room, a thing keeps the timeline
 * beside it that it was opened from. Somebody who came to it another way sees it alone, for nothing says which one it was.
 *
 * Decided when it is opened. Whoever then turns the tablet in their hand keeps the same page, and what they were saying
 * into it. The style sheet hides the timeline when there is no room for it any more.
 */
export function useWasOpened(pathname: string): string | null {
  const [place, setPlace] = useState(() => placeOf(pathname, null))
  if (place.pathname === pathname) return place.shown
  const next = placeOf(pathname, place.list)
  setPlace(next)
  return next.shown
}

function placeOf(pathname: string, last: string | null) {
  if (LIST.test(pathname)) return { pathname, list: pathname, shown: pathname }
  const list = ONE_OF_IT.test(pathname) ? last : null
  return { pathname, list, shown: hasRoom() ? list : null }
}
