import type { Circle, CircleId, NewsItem } from '@anvaya/shared'

/** The ring never shows more. What doesn't fit is one tap away, in the list. */
export const RING = 6

/** Those with something new first, and otherwise in the order the backend gives. */
export function inOrder(circles: Circle[], news: Pick<NewsItem, 'circleId'>[]): Circle[] {
  const fresh = new Set<CircleId>(news.map(({ circleId }) => circleId))
  return [...circles.filter(({ id }) => fresh.has(id)), ...circles.filter(({ id }) => !fresh.has(id))]
}

/** With more than fit, the last place leads to the list. Until then every circle keeps its place. */
export function onRing(circles: Circle[], news: Pick<NewsItem, 'circleId'>[]): { shown: Circle[]; more: number } {
  if (circles.length <= RING) return { shown: circles, more: 0 }
  return { shown: inOrder(circles, news).slice(0, RING - 1), more: circles.length - RING + 1 }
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
