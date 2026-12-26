import type { ReactNode } from 'react'
import { CAST } from '../puppets/cast'
import type { Figure } from '../puppets/cast'
import { OnStage } from '../puppets/puppet'

/** The moon of the teaser, which is the lamp once one is at home. */
export function Moon({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g transform={`translate(${String(x)} ${String(y)}) scale(${String(r / 100)})`}>
      <circle className="moon" r="100" />
      <g className="craters">
        <circle cx="-46" cy="-44" r="15" />
        <circle cx="-66" cy="8" r="7" />
        <circle cx="52" cy="-58" r="9" />
        <circle cx="70" cy="14" r="13" />
      </g>
    </g>
  )
}

export function Stars() {
  return (
    <g className="stars">
      <circle cx="4" cy="52" r="2.500" />
      <circle cx="38" cy="4" r="1.800" />
      <circle cx="318" cy="16" r="2.200" />
      <circle cx="352" cy="74" r="1.800" />
      <circle cx="-120" cy="30" r="2.200" />
      <circle cx="-300" cy="90" r="2" />
      <circle cx="520" cy="40" r="2.400" />
      <circle cx="700" cy="110" r="1.800" />
    </g>
  )
}

/** Somebody in front of the one light of this page, standing on a hill. */
export function Lit({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <svg
      className="lit"
      viewBox="0 0 360 330"
      preserveAspectRatio="xMidYMax meet"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <Stars />
      <path
        className="far-hill"
        d="M-900 330V262Q-420 176-120 262Q20 300 180 280Q340 262 470 230Q800 160 1260 262V330Z"
      />
      <Moon x={180} y={166} r={150} />
      <path className="near-hill" d="M-900 330V300Q-300 250 -40 292Q180 318 400 288Q700 250 1260 300V330Z" />
      <path className="hill-line" d="M-900 332Q180 262 1260 332V340H-900Z" />
      {children}
    </svg>
  )
}

/** Half of the light over the edge of the page, and somebody in it who looks at the title. Alone, it waits for somebody. */
export function Rise({ figure, isForRoom = false }: { figure?: Figure | undefined; isForRoom?: boolean }) {
  return (
    <svg
      className={`rise ${isForRoom ? 'for-room' : ''}`}
      viewBox="0 0 200 178"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
    >
      <Moon x={100} y={98} r={96} />
      {figure && <OnStage figure={figure} x={102} y={246} size={208 / CAST[figure].tall} isTurned />}
    </svg>
  )
}

/** More of them would be too small to know. */
const MOST = 5

/** Everybody in front of the same light. Only where the night has room for it. */
export function Family({ figures }: { figures: Figure[] }) {
  const shown = figures.slice(0, MOST)
  const apart = Math.min(76, 330 / shown.length)
  return (
    <svg className="rise for-room" viewBox="0 0 400 300" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <Moon x={200} y={172} r={166} />
      {shown.map((figure, n) => (
        <OnStage
          key={`${figure} ${String(n)}`}
          figure={figure}
          x={196 + (n - (shown.length - 1) / 2) * apart}
          y={312}
          size={(figure === 'child' ? 0.7 : 1) * (shown.length > 3 ? 0.86 : 1)}
          isTurned={n >= shown.length / 2 && shown.length > 1}
        />
      ))}
    </svg>
  )
}

const PHASES = {
  /** Something new, and it can be heard. */
  full: <circle cx="20" cy="20" r="17" />,
  /** On its way: more of it comes by itself. */
  half: (
    <>
      <circle cx="20" cy="20" r="16" fill="none" stroke="currentColor" strokeWidth="2.500" />
      <path d="M20 4a16 16 0 010 32z" />
    </>
  ),
  /** Nobody else is in it. */
  ring: <circle cx="20" cy="20" r="15.500" fill="none" stroke="currentColor" strokeWidth="3" />,
}

/** How things are, without a word. The words always stand beside it. */
export function Phase({ is }: { is: keyof typeof PHASES }) {
  return (
    <svg className="phase" viewBox="0 0 40 40" aria-hidden="true">
      {PHASES[is]}
    </svg>
  )
}
