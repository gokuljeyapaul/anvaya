/**
 * What to do with each element. One that isn't listed is hidden: tags, titles, dates, attachments and chapters.
 * `blank` keeps an element that must be there, but not its words.
 */
export type Rule = 'keep' | 'blank' | 'type' | 'codec' | 'private' | 'block' | { open: Rules; mayBeUnsized?: true }
export type Rules = Partial<Record<number, Rule>>

const keep = (...ids: number[]): Rules => Object.fromEntries(ids.map((id) => [id, 'keep' as const]))

const HEADER: Rules = keep(0x4286, 0x42f7, 0x42f2, 0x42f3, 0x4282, 0x4287, 0x4285)
/** How time is counted, and how long it lasts. The last two name the app that recorded it. */
const INFO: Rules = { ...keep(0x2ad7b1, 0x4489), 0x4d80: 'blank', 0x5741: 'blank' }
const TRACK: Rules = {
  // Its number, and how it is played and stored.
  ...keep(0xd7, 0x73c5, 0xb9, 0x88, 0x55aa, 0x9c, 0x6de7, 0x6df8, 0x23e383, 0x234e7a, 0x23314f),
  // Its languages, sound and picture.
  ...keep(0x22b59c, 0x22b59d, 0xaa, 0x56aa, 0x56bb, 0x55ee, 0x41e4, 0xe0, 0xe1),
  0x83: 'type',
  0x86: 'codec',
  0x63a2: 'private',
}
const GROUP: Rules = { ...keep(0x9b, 0xfb, 0x75a1, 0x75a2), 0xa1: 'block' }
const CLUSTER: Rules = { ...keep(0xe7, 0xa7, 0xab), 0xa3: 'block', 0xa0: { open: GROUP } }
const SEGMENT: Rules = {
  ...keep(0x114d9b74, 0x1c53bb6b),
  0x1549a966: { open: INFO },
  0x1654ae6b: { open: { 0xae: { open: TRACK } } },
  0x1f43b675: { open: CLUSTER, mayBeUnsized: true },
}
export const FILE: Rules = { 0x1a45dfa3: { open: HEADER }, 0x18538067: { open: SEGMENT, mayBeUnsized: true } }
