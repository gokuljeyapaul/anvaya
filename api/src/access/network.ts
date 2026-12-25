/** Cloudflare writes it itself, whatever the visitor sent. On this machine there is none. */
export const addressOf = (request: Request): string => request.headers.get('cf-connecting-ip') ?? ''

const PARTS = 8
const PARTS_OF_A_HOME = 4

/** One line gets a whole /64 of the newer addresses, so all of those count as one. */
export function networkOf(address: string): string {
  if (!address.includes(':')) return address
  const [before = [], after = []] = address.split('::').map((half) => half.split(':').filter((part) => part !== ''))
  const left = address.includes('::') ? Math.max(0, PARTS - before.length - after.length) : 0
  const parts = [...before, ...Array.from({ length: left }, () => '0'), ...after]
  return parts
    .slice(0, PARTS_OF_A_HOME)
    .map((part) => parseInt(part, 16).toString(16))
    .join(':')
}
