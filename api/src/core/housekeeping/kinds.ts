/** Everything that is kept only for a while, and for how many days at first. */
export const KEEP = {
  unusedUploads: 1,
  lostFiles: 1,
  endedLinks: 30,
  finishedWork: 7,
  failedWork: 30,
  records: 90,
  quietCircles: 'never',
} as const

export type Kind = keyof typeof KEEP
export type Keep = Record<Kind, number | 'never'>
export const KINDS = Object.keys(KEEP) as Kind[]

export interface Line {
  kind: Kind
  count: number
  bytes: number
}
