import type { ReactNode } from 'react'

/** Everybody looks to the right, and stands on 0. A cut lets the light through, as in a puppet of leather. */
export const cut = 'var(--cut)'

/** A head from the side, on a neck that ends at 0. */
export const HEAD = (
  <path d="M-9 6L-9-5C-16-9-21-17-21-28C-21-43-10-51 2-51C12-51 18-45 18-37L18-33C19-29 25-25 26-22C26-20 23-19 21-19L21-16L23-14L20.5-12L21.500-9C22-4 17-2 12-2L8-2L8 6Z" />
)

/** An eye as large as a puppet needs, so that it is seen from the last row. */
export const EYE = (
  <>
    <path d="M1-30Q8-38 16-30Q8-25 1-30Z" fill={cut} />
    <circle cx="9.500" cy="-30.500" r="2.700" />
    <path d="M11-14Q15-9 21-11" fill="none" stroke={cut} strokeWidth="1.800" strokeLinecap="round" />
  </>
)

export const GLASSES = (
  <path d="M1-30a8 8 0 1016 0a8 8 0 10-16 0M1-31L-14-33" fill="none" stroke={cut} strokeWidth="2.200" />
)

export const at = (x: number, y: number, children: ReactNode, turn = 0) => (
  <g transform={`translate(${String(x)} ${String(y)}) rotate(${String(turn)})`}>{children}</g>
)

/** An arm of two pieces with a hand. Where they join there is a small hole, as for the thread. */
export function Arm({ d, joints }: { d: string; joints: [number, number][] }) {
  return (
    <>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
      {joints.map(([cx, cy]) => (
        <circle key={`${String(cx)},${String(cy)}`} className="cut" cx={cx} cy={cy} r="2" fill={cut} />
      ))}
    </>
  )
}

/** A row of holes along a hem. */
export const Holes = ({ d, apart = 8, size = 3.2 }: { d: string; apart?: number; size?: number }) => (
  <path
    className="cut"
    d={d}
    fill="none"
    stroke={cut}
    strokeWidth={size}
    strokeLinecap="round"
    strokeDasharray={`0.1 ${String(apart)}`}
  />
)

export const Line = ({ d, width = 2 }: { d: string; width?: number }) => (
  <path className="cut" d={d} fill="none" stroke={cut} strokeWidth={width} strokeLinecap="round" />
)

/** Where the hair begins. */
export const Hairline = ({ d }: { d: string }) => <Line d={d} width={1.6} />
