import type { ReactNode } from 'react'
import { Arm, at, cut, EYE, GLASSES, Hairline, HEAD, Holes, Line } from './head'

const FEET = <path d="M-13-8H-1V-4L9-2V0H-13ZM6-8H18V-4L28-2V0H6Z" />

const grandfather = (
  <>
    {FEET}
    <path d="M-14-152Q8-160 24-146L28-100L30-6Q6-2-22-6L-24-100Q-26-140-14-152Z" />
    <path d="M-20-150Q-4-160 6-153L-16-60L-34-52Q-34-110-20-150Z" />
    <Line d="M-28-60L-13-66" />
    <Holes d="M-30-68L-14-74" apart={6} size={2.6} />
    <Line d="M2-98L4-10" width={1.6} />
    <Line d="M12-98L18-10" width={1.6} />
    <Holes d="M-20-14Q4-9 28-14" />
    {at(
      12,
      -152,
      <>
        {HEAD}
        <path d="M-20-34Q-27-22-14-10L-10-22Z" />
        <circle cx="-7" cy="-22" r="3.500" fill={cut} />
        <path d="M22-18Q14-20 8-12Q16-13 23-14Z" fill={cut} />
        {EYE}
        {GLASSES}
      </>,
      8,
    )}
    <Arm
      d="M14-138L40-112L58-104"
      joints={[
        [14, -138],
        [40, -112],
      ]}
    />
    <path d="M59-106V0" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
    <path d="M59-104q0-9 8-9q7 0 7 7" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
  </>
)

const father = (
  <>
    {FEET}
    <path d="M-18-160Q4-168 22-158L26-120L24-84L30-6Q8-2-18-6L-22-84L-26-130Q-28-152-18-160Z" />
    <Line d="M-22-88Q2-82 24-88" />
    <Line d="M8-158L10-92" width={1.6} />
    <Holes d="M14-152L16-98" apart={12} size={2.6} />
    <Line d="M4-78L-4-10" width={1.6} />
    <Holes d="M-16-14Q6-9 28-14" />
    {at(
      6,
      -163,
      <>
        {HEAD}
        <path d="M-22-24Q-26-56 4-56Q22-55 20-42Q8-47-2-42Q-8-34-9-22Q-16-16-22-24Z" />
        <Hairline d="M18-43Q8-47-3-42Q-9-34-10-22" />
        <path d="M23-18Q15-21 9-13Q16-14 24-14Z" fill={cut} />
        {EYE}
      </>,
    )}
    <Arm d="M-14-148L-34-118L-26-88" joints={[[-34, -118]]} />
    <Arm
      d="M16-146L44-128L56-160"
      joints={[
        [16, -146],
        [44, -128],
      ]}
    />
    <path d="M51-160Q48-176 53-180Q56-180 57-172L62-183Q67-183 65-172Q74-174 71-166L62-154Z" />
  </>
)

const mother = (
  <>
    {FEET}
    <path d="M-14-154Q4-161 18-152L20-120L15-98L34-6Q6-1-26-6L-16-98L-20-126Q-22-146-14-154Z" />
    <path d="M-12-155Q2-161 8-155L-12-96L-44-30L-56-38Q-30-92-20-130Z" />
    <Holes d="M-50-38L-20-92Q-12-108 4-150" />
    <Line d="M-42-34L-16-88" width={1.6} />
    <Line d="M8-92Q14-50 22-10" width={1.6} />
    <Line d="M-2-92Q0-50 4-8" width={1.6} />
    <Holes d="M-22-14Q6-8 31-14" />
    {at(
      6,
      -156,
      <>
        {HEAD}
        <path d="M19-39Q16-58-2-58Q-28-57-28-28Q-31 4-31 42L-26 52L-20 44Q-21 14-14-6Q-10-24-4-36Q8-44 19-39Z" />
        <Hairline d="M17-41Q4-45-5-36Q-11-26-12-20" />
        <Holes d="M-23-14Q-26 10-26 40" apart={9} size={3.6} />
        <circle cx="-6" cy="-15" r="4" fill={cut} />
        <circle cx="15" cy="-37" r="2.200" fill={cut} />
        {EYE}
      </>,
    )}
    <Line d="M-6-150Q6-142 16-150" width={2.4} />
    <Arm
      d="M12-142L34-114L62-118"
      joints={[
        [12, -142],
        [34, -114],
      ]}
    />
    <Line d="M48-121l1 11M53-122l1 11" />
    <path d="M60-123Q76-126 80-119Q74-112 60-112Z" />
  </>
)

const grandmother = (
  <>
    {FEET}
    <path d="M-20-132Q4-142 24-126L26-100L20-84L32-6Q6-1-30-6L-24-84L-32-108Q-32-126-20-132Z" />
    <path d="M-18-134Q-2-141 6-134L-10-84L-40-22L-54-30Q-36-80-32-112Z" />
    <Holes d="M-48-28L-18-86L2-130" />
    <Line d="M6-80Q14-40 20-10" width={1.6} />
    <Line d="M-4-80Q0-40 2-8" width={1.6} />
    <Holes d="M-26-14Q4-8 30-14" />
    {at(
      16,
      -131,
      <>
        {HEAD}
        <path d="M18-40Q10-57-6-55Q-24-50-22-28Q-20-16-12-20Q-10-36 4-44Q12-46 18-40Z" />
        <Hairline d="M17-41Q8-46-3-39Q-10-32-11-22" />
        <circle cx="-25" cy="-26" r="12" />
        <path d="M-33-32a12 12 0 0110-6" fill="none" stroke={cut} strokeWidth="2.400" strokeLinecap="round" />
        <circle cx="-5" cy="-14" r="4.500" fill={cut} />
        {EYE}
        {GLASSES}
      </>,
      12,
    )}
    <Line d="M-8-128Q8-118 20-125" width={2.4} />
    <Arm
      d="M14-116L36-90L60-104"
      joints={[
        [14, -116],
        [36, -90],
      ]}
    />
    <Line d="M46-101l5 10M51-104l5 10" />
    <path d="M56-108Q66-120 76-118Q74-106 62-99Z" />
  </>
)

const child = (
  <>
    <path d="M-12-36H0L1-6L10-3V0H-11ZM5-36H17L20-6L29-3V0H8Z" />
    <path d="M-10-90Q4-96 16-88L24-32Q4-26-18-32Z" />
    <Holes d="M-13-39Q4-33 20-39" apart={7} />
    <Line d="M4-90L6-46" width={1.6} />
    {at(
      3,
      -92,
      <>
        <g transform="scale(1.06)">
          {HEAD}
          <path d="M19-38Q12-58-6-55Q-26-50-24-24Q-22-10-10-10Q-14-26-4-38Q8-44 19-38Z" />
          <path d="M-7-53Q-18-62-12-72Q-6-66-4-76Q2-68 6-73Q9-62 1-53Z" />
          <Hairline d="M18-40Q6-44-4-36Q-10-28-11-14" />
          {EYE}
        </g>
      </>,
    )}
    <Arm d="M-6-82L-26-68L-38-88" joints={[[-26, -68]]} />
    <Arm
      d="M12-80L34-74L46-96"
      joints={[
        [12, -80],
        [34, -74],
      ]}
    />
    <circle cx="-39" cy="-91" r="7" />
    <circle cx="47" cy="-99" r="7" />
  </>
)

/** Somebody of whom we know nothing but a name. Neither a he nor a she. */
const young = (
  <>
    {FEET}
    <path d="M-12-82H4L2-6H-13ZM4-82H20L18-6H6Z" />
    <path d="M-17-158Q4-165 20-156L22-122L26-62Q4-55-24-62L-22-122Q-26-150-17-158Z" />
    <Holes d="M-19-68Q4-61 22-68" />
    <Line d="M8-156L9-118" width={1.6} />
    {at(
      5,
      -160,
      <>
        {HEAD}
        <path d="M22-41Q28-55 13-56Q7-64-4-60Q-15-64-20-54Q-31-50-28-39Q-34-30-26-23Q-26-13-15-13Q-11-20-10-27Q-6-38 4-42Q14-45 22-41Z" />
        <Hairline d="M18-40Q8-44 0-38Q-8-31-10-20" />
        {EYE}
      </>,
    )}
    <Line d="M-24-148L18-84" width={2.4} />
    <path d="M10-92L34-88L30-58L6-62Z" />
    <Line d="M12-78L30-75" />
    <Arm d="M-12-146L-28-116L-16-88" joints={[[-28, -116]]} />
    <Arm
      d="M14-146L40-132L50-162"
      joints={[
        [14, -146],
        [40, -132],
      ]}
    />
    <path d="M42-184h13v26h-13z" />
  </>
)

const wrapped = (
  <>
    {FEET}
    <path d="M-10-60H18L20-6H-14Z" />
    <path d="M-16-156Q6-164 22-152Q38-120 34-52L14-40L-34-50Q-34-130-16-156Z" />
    <Holes d="M-29-58L13-49L29-59" />
    <Line d="M20-150Q0-120-24-104" />
    <Line d="M24-138Q6-104-26-84" width={1.6} />
    {at(
      6,
      -158,
      <>
        {HEAD}
        <path d="M19-40Q8-58-8-55Q-24-50-23-28Q-22-20-12-20Q-10-36 4-43Q12-46 19-40Z" />
        <Hairline d="M18-42Q8-47-2-40Q-9-32-11-20" />
        {EYE}
      </>,
    )}
    <Arm d="M16-122L38-104L30-92" joints={[[38, -104]]} />
  </>
)

/** `tall` is where the head ends, for whatever stands beside it. */
export const CAST = {
  grandfather: { drawn: grandfather, tall: 206 },
  grandmother: { drawn: grandmother, tall: 188 },
  father: { drawn: father, tall: 222 },
  mother: { drawn: mother, tall: 216 },
  child: { drawn: child, tall: 170 },
  young: { drawn: young, tall: 220 },
  wrapped: { drawn: wrapped, tall: 216 },
} satisfies Record<string, { drawn: ReactNode; tall: number }>
export type Figure = keyof typeof CAST
