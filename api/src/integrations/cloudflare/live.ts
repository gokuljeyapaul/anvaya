import type { Line, LivePort, WhichLines } from '../live-port'

/** The part that we use of what Cloudflare gives for a kind of object, where each name has one of its own. */
export interface Objects {
  idFromName: (name: string) => unknown
  get: (id: unknown) => { fetch: (address: string, init: RequestInit) => Promise<Response> }
}

/** It never leaves Cloudflare. Only a Worker of ours can ask an object. */
const HERE = 'https://lines'
/** Each names the lines of one person, so an object needs no more than this. See worker/live-lines. */
export const LINE_PATHS = { open: '/open', ring: '/ring', hangUp: '/hang-up' } as const

const handedOn = new WeakSet<Response>()
/** An open connection is lost when its answer is copied, so this one has to go out as it is. */
export const isOpenLine = (answer: Response) => handedOn.has(answer)

/** One object for each person holds all their lines, and sleeps while nothing happens. */
export function createCloudflareLive(objects: Objects): LivePort {
  async function ask(name: string, path: string, init: RequestInit): Promise<Response> {
    const answer = await objects.get(objects.idFromName(name)).fetch(HERE + path, init)
    if (!answer.ok && answer.status !== 101) throw new Error('The object of a live line refused')
    return answer
  }

  return {
    async ring(names) {
      const rung = await Promise.allSettled(names.map((name) => ask(name, LINE_PATHS.ring, { method: 'POST' })))
      return names.filter((_, i) => rung[i]?.status === 'rejected')
    },
    async hangUp(name, which) {
      await ask(name, `${LINE_PATHS.hangUp}?${String(new URLSearchParams(asQuery(which)))}`, { method: 'POST' })
    },
    /** Of the request, only that it wants a WebSocket goes along: no cookie, and not where it came from. */
    async accept(_request: Request, { name, session, endsAt }: Line) {
      const line = new URLSearchParams({ session, endsAt: String(endsAt) })
      const answer = await ask(name, `${LINE_PATHS.open}?${String(line)}`, { headers: { upgrade: 'websocket' } })
      handedOn.add(answer)
      return answer
    },
  }
}

const asQuery = (which: WhichLines): Record<string, string> => (which === 'all' ? {} : { ...which })
/** The other way round. */
export function linesIn(query: URLSearchParams): WhichLines {
  const [session, allBut] = [query.get('session'), query.get('allBut')]
  if (session !== null) return { session }
  return allBut === null ? 'all' : { allBut }
}
