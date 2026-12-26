import type { ChildStory } from '@anvaya/shared'
import type { ReactNode } from 'react'
import { cut } from './head'

type Scene = ChildStory['scenes'][number]

/** Behind everybody, in the colour of paper held against a lamp. They stand on 0 and are 390 wide. */
export const PLACES: Record<NonNullable<Scene['place']>, ReactNode> = {
  home: (
    <>
      <path d="M30-96L112-158L194-96L182-88V0H42V-88Z" />
      <path d="M58-70H86V-40H58ZM106-72H142V0H106Z" fill={cut} />
      <path d="M270 0V-54q-34-6-30-36 12-34 44-26 34 4 28 34-6 24-32 28V0Z" />
    </>
  ),
  school: (
    <>
      <path d="M24-92H146V-120H156V-146L196-138L166-128V-120H244V-92H366V0H24Z" />
      <path
        d="M46-66H76V-34H46ZM96-66H126V-34H96ZM264-66H294V-34H264ZM314-66H344V-34H314ZM176-74q19-20 38 0V0H176Z"
        fill={cut}
      />
    </>
  ),
  village_street: (
    <>
      <path d="M0-70L46-112L94-70V0H0ZM300-78L346-122L390-84V0H308V-78Z" />
      <path d="M30-46H60V0H30ZM334-52H364V0H334Z" fill={cut} />
      <path d="M118 0Q126-70 116-128L124-130Q136-70 130 0ZM120-128Q88-146 72-118Q92-134 120-128ZM120-128Q112-164 80-160Q108-154 120-128ZM120-128Q138-164 168-150Q138-150 120-128ZM120-128Q154-136 164-106Q146-128 120-128Z" />
    </>
  ),
  temple: (
    <>
      <path d="M96 0V-54H108V-76H116V-98H126V-120H136V-140H146V-160Q195-186 244-160V-140H254V-120H264V-98H274V-76H282V-54H294V0Z" />
      <path
        d="M172-48q23-26 46 0V0H172ZM130-70H260V-64H130ZM140-92H250V-86H140ZM150-114H240V-108H150ZM160-134H230V-128H160Z"
        fill={cut}
      />
      <path d="M20 0V-40H64V0ZM326 0V-40H370V0Z" />
    </>
  ),
  riverbank: (
    <>
      <path d="M0-34Q48-52 97-34T195-34T292-34T390-34V-20Q342-6 292-20T195-20T97-20T0-20Z" />
      <path d="M300-40Q296-100 312-134Q318-100 312-40ZM322-40Q330-90 350-112Q344-80 334-40ZM286-40Q280-80 262-96Q270-70 276-40Z" />
      <path d="M40-46H128Q118-28 104-28H62Q46-30 40-46ZM82-48V-116L122-58Z" />
    </>
  ),
}

/** What a story speaks of, held up on a stick beside whoever tells it. Around 0, and about 60 large. */
export const OBJECTS: Record<Scene['objects'][number], ReactNode> = {
  murukku: (
    <path
      d="M2 2a5 5 0 01-8-4a10 10 0 0119-3a16 16 0 01-26 18a22 22 0 1138-25"
      fill="none"
      stroke="currentColor"
      strokeWidth="7"
      strokeLinecap="round"
    />
  ),
  tooth: (
    <>
      <path d="M-22-20Q-12-30 0-22Q12-30 22-20Q28-6 19 8Q15 28 9 28Q4 28 0 10Q-4 28-9 28Q-15 28-19 8Q-28-6-22-20Z" />
      <path d="M-14-14Q-10-19-4-17" fill="none" stroke={cut} strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  tree: <path d="M-5 34L-4 6Q-30 12-34-8Q-34-26-16-26Q-8-42 8-36Q30-38 32-16Q34 8 5 6L7 34Z" />,
  lamp: (
    <>
      <path d="M-32 0H32Q28 14 10 16V24H18V32H-18V24H-10V16Q-28 14-32 0Z" />
      <path d="M0-36Q14-20 0-5Q-14-20 0-36Z" className="flame" />
    </>
  ),
  bicycle: (
    <path
      d="M-22 6a14 14 0 110 28 14 14 0 010-28ZM24 6a14 14 0 110 28 14 14 0 010-28ZM-22 20L-10-8H16L24 20M-10-8L2 20H-22M2 20L16-8L12-20H22M-10-8L-14-18M-22-18H-8"
      fill="none"
      stroke="currentColor"
      strokeWidth="4.500"
      strokeLinejoin="round"
      strokeLinecap="round"
    />
  ),
  letter: (
    <>
      <path d="M-32-22H32V22H-32Z" />
      <path d="M-28-18L0 6L28-18" fill="none" stroke={cut} strokeWidth="3.500" />
    </>
  ),
  cow: (
    <>
      <path d="M-34-12Q-10-18 12-14L18-22Q12-34 20-34Q20-26 26-26Q32-26 34-34Q40-32 34-22L42-8Q40 2 30 0L22 6V32H14V10H-18V32H-26V8Q-32 4-34-12ZM-36-12Q-44 4-40 18L-36 18Q-38 4-33-6Z" />
      <circle cx="29" cy="-14" r="2.500" fill={cut} />
    </>
  ),
  tortoise: (
    <>
      <path d="M-30 14Q-24-22 2-22Q26-20 30 8Q32-4 42-4Q50 0 46 8Q40 14 32 16V26H20V18H-12V26H-24V18Z" />
      <path d="M-18 8L-8-10L4 8M4 8L12-12L22 6" fill="none" stroke={cut} strokeWidth="3" />
    </>
  ),
  hare: (
    <>
      <path d="M-26 30Q-34 0-6-4Q2-6 6-12Q-6-40 2-44Q12-36 14-18Q16-42 24-42Q28-28 20-14Q34-8 30 4Q24 12 14 8L16 30Z" />
      <circle cx="21" cy="-4" r="2.500" fill={cut} />
    </>
  ),
  rain: (
    <path
      d="M-24-26L-30-10M0-30L-6-14M24-26L18-10M-14 0L-20 16M10-2L4 14M34 2L28 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="5"
      strokeLinecap="round"
    />
  ),
}
