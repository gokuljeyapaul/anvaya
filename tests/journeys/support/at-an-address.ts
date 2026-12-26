import { readFile } from 'node:fs/promises'
import { API_VERSION, LIVE } from '@anvaya/shared'
import { vi } from 'vitest'
import type { whereTo } from '../../../scripts/where-to'
import { mark } from '../../support/safety'
import { posts } from './doings'
import { goesHome, opensAccount } from './person'
import type { Need, Place } from './place'

export type Where = Omit<ReturnType<typeof whereTo>, 'rest'>

/**
 * Long enough for the made-up AI to finish, one step after the other. Not as long as a minute: whatever only comes with
 * the work of the next minute comes too late for a family.
 */
const PATIENCE = { timeout: 30_000, interval: 250 }

/** A server that is running somewhere. What it can't give, it says in `has`. */
export function atAnAddress({ at, origin, emails, isLocal, withAi }: Where): Place {
  const address = at ?? ''
  const has = new Set<Need>()
  if (emails !== null) has.add('emails')
  if (withAi) has.add('ai')
  const onlyInMemory = () => {
    throw new Error('Only a server in memory can do this, so the journey has to say what it needs')
  }

  return {
    has,
    origin: origin ?? '',
    ask: async (request, home) => {
      const { pathname, search } = new URL(request.url)
      const headers = new Headers(request.headers)
      // Without Cloudflare in front, everybody would be in one home, which opens ten accounts a day.
      if (isLocal) headers.set('cf-connecting-ip', home)
      const body = request.method === 'GET' || request.method === 'DELETE' ? null : await request.text()
      return fetch(address + pathname + search, { method: request.method, headers, body })
    },
    line: async (cookie, home, from = origin ?? '') => {
      const headers = { cookie, origin: from, ...(isLocal ? { 'cf-connecting-ip': home } : {}) }
      // Node's own can send the headers that a browser sends by itself.
      const options = { headers } as unknown as string[]
      const socket = new WebSocket(address.replace(/^http/, 'ws') + API_VERSION + LIVE.path, options)
      const heard: string[] = []
      socket.addEventListener('message', ({ data }) => heard.push(String(data)))
      const isIn = await new Promise<boolean>((resolve) => {
        socket.addEventListener('open', () => {
          resolve(true)
        })
        for (const kind of ['error', 'close'])
          socket.addEventListener(kind, () => {
            resolve(false)
          })
      })
      return {
        refused: isIn ? null : 0,
        heard: () => heard,
        isOpen: () => socket.readyState === WebSocket.OPEN,
      }
    },
    put: async (url, file, contentType) => {
      const headers = { 'content-type': contentType, 'if-none-match': '*' }
      const { ok, status } = await fetch(url, { method: 'PUT', headers, body: file })
      if (!ok) throw new Error(`The file was refused with ${String(status)}`)
    },
    open: async (url) => {
      const response = await fetch(url)
      return response.ok ? new Uint8Array(await response.arrayBuffer()) : null
    },
    eventually: (look) => vi.waitFor(look, PATIENCE),
    emailsTo: (address) =>
      vi.waitFor(async () => {
        const printed = await readFile(emails ?? '', 'utf8')
        const all = [...printed.matchAll(/^--- Email to (\S+): .*\n\n([\s\S]*?)\n---$/gm)]
        const texts = all.filter(([, to]) => to === address).map(([, , text = '']) => text)
        if (texts.length === 0) throw new Error(`The server has printed no email to ${address}`)
        return texts
      }, PATIENCE),
    daysPass: onlyInMemory,
    minutesPass: onlyInMemory,
    nightPasses: onlyInMemory,
    planted: {
      judges: onlyInMemory,
      breaks: onlyInMemory,
      mends: onlyInMemory,
      hears: onlyInMemory,
      stopsChecking: onlyInMemory,
      checksAgain: onlyInMemory,
      allows: onlyInMemory,
      makesAdmins: onlyInMemory,
    },
    isWell: () => undefined,
  }
}

/** Every name and word is checked, which costs something when the check is a real one. Asking for this costs a paisa then. */
export async function expectPretending(place: Place, { withAi }: Where): Promise<void> {
  const around = { place, home: '2001:db8::1', run: crypto.randomUUID().slice(0, 8) }
  const person = await opensAccount(around, 'Somebody')
  try {
    const circle = await person.does('startCircle', { name: 'Only a try' })
    const { id } = await posts(person, mark('violence', 0.97), [circle])
    const { check } = await place.eventually(async () => {
      const post = await person.does('seePost', { postId: id })
      if (post.check?.status === 'checking') throw new Error('It is still being checked')
      return post
    })
    if (check?.about === 'violence') (place.has as Set<Need>).add('rehearsal')
    else if (!withAi) {
      throw new Error('This server has real AI, so even checking a word costs money. If that is fine, add --with-ai.')
    }
  } finally {
    await goesHome(around, [person])
  }
}
