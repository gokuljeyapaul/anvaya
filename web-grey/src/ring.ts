import type { CircleAtHome } from '@anvaya/shared'
import { circlesInOrder } from '../../web/src/flows'

/** The ring never shows more. What doesn't fit is one tap away, in the list. */
export const RING = 6

/**
 * The pinned ones first, as they chose. The others each keep their place while all of them fit. With more, those with
 * something new come before the rest, and the last place leads to the list.
 */
export function onRing(circles: CircleAtHome[]): { shown: CircleAtHome[]; more: number } {
  const ordered = circlesInOrder(circles)
  const pinned = ordered.filter((circle) => circle.pinned !== null)
  const isOther = (circle: CircleAtHome) => circle.pinned === null
  if (circles.length <= RING) return { shown: [...pinned, ...circles.filter(isOther)], more: 0 }
  const others = ordered.filter(isOther)
  const first = [...pinned, ...others.filter(({ hasNew }) => hasNew), ...others.filter(({ hasNew }) => !hasNew)]
  return { shown: first.slice(0, RING - 1), more: circles.length - RING + 1 }
}

/** Where one of them goes, in percent of the ring's box. Never straight above or below, where names would touch. */
export function placeOn(n: number, total: number): { left: string; top: string } {
  const start = total === 1 ? 45 : total === 3 || total === 6 ? 30 : 22.5
  const angle = ((-90 + start + (360 / total) * n) * Math.PI) / 180
  return {
    left: `${(50 + 36.8 * Math.cos(angle)).toFixed(1)}%`,
    top: `${(48 + 36.6 * Math.sin(angle)).toFixed(1)}%`,
  }
}
