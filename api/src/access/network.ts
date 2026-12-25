/** Cloudflare writes it itself, whatever the visitor sent. On this machine there is none. */
export const addressOf = (request: Request): string => request.headers.get('cf-connecting-ip') ?? ''

const PARTS = 8
const PARTS_OF_A_HOME = 4
/** What one customer can rent in one go. */
const PARTS_OF_A_RANGE = 3
/** Phone companies put many homes in one range, so it gets more than one of them, but not without end. */
const HOMES_IN_A_RANGE = 5

export interface Network {
  name: string
  /** How many times as much as one home it may do. */
  times: number
}

/** One line gets a whole /64 of the newer addresses, so all of those count as one. So does the /48 around it, for more. */
export function networksOf(address: string): [Network, ...Network[]] {
  if (!address.includes(':')) return [{ name: address, times: 1 }]
  const parts = partsOf(address)
  return [
    { name: parts.slice(0, PARTS_OF_A_HOME).join(':'), times: 1 },
    { name: parts.slice(0, PARTS_OF_A_RANGE).join(':'), times: HOMES_IN_A_RANGE },
  ]
}

function partsOf(address: string): string[] {
  const [before = [], after = []] = address.split('::').map((half) => half.split(':').filter((part) => part !== ''))
  const left = address.includes('::') ? Math.max(0, PARTS - before.length - after.length) : 0
  const parts = [...before, ...Array.from({ length: left }, () => '0'), ...after]
  return parts.map((part) => parseInt(part, 16).toString(16))
}
