import { SafetyThing } from '@anvaya/shared'

const PLACES: Partial<Record<string, SafetyThing['kind']>> = {
  posts: 'post',
  letters: 'letter',
  memories: 'memory',
  circles: 'circle',
  threads: 'thread',
}

/**
 * What an address of Anvaya is about, for an order that names one. A story, a question or a reply has the address behind
 * "Something is wrong here", and so does a person. Of a circle or a thread it is only the name. Null for anything else.
 */
export function thingAt(address: string): SafetyThing | null {
  const url = readAddress(address.trim())
  if (!url) return null
  const [, place = '', id = '', ...more] = url.pathname.split('/')
  const [asked] = [...url.searchParams]
  const isReport = place === 'report' && asked !== undefined
  const kind = isReport ? asked[0] : more.length === 0 ? PLACES[place] : undefined
  return SafetyThing.safeParse({ kind, id: isReport ? asked[1] : id }).data ?? null
}

/** Null for what is no address. `URL.parse` isn't there on an older phone. */
function readAddress(address: string): URL | null {
  try {
    return new URL(address, 'here://anvaya')
  } catch {
    return null
  }
}
