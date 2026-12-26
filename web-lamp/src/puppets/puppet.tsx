import { CAST } from './cast'
import type { Figure } from './cast'

interface OnStage {
  figure: Figure
  x?: number
  y?: number
  size?: number
  /** Everybody looks to the right, unless somebody stands there to talk to. */
  isTurned?: boolean
}

/** One puppet inside a drawing. The light comes from behind, so its edge glows on one side. */
export function OnStage({ figure, x = 0, y = 0, size = 1, isTurned = false }: OnStage) {
  const { drawn } = CAST[figure]
  return (
    <g transform={`translate(${String(x)} ${String(y)}) scale(${String(isTurned ? -size : size)} ${String(size)})`}>
      <g className="edge" transform="translate(-3 -2.500)">
        {drawn}
      </g>
      <g className="body">{drawn}</g>
    </g>
  )
}

/** One puppet by itself. Whoever can't see it reads the name beside it. */
export function Puppet({ figure, isTurned = false }: Pick<OnStage, 'figure' | 'isTurned'>) {
  return (
    <svg className={`puppet ${figure}`} viewBox="-62 -226 146 228" aria-hidden="true">
      <OnStage figure={figure} isTurned={isTurned} />
    </svg>
  )
}
