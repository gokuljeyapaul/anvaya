import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { buffer } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'
import { afterAll } from 'vitest'
import type { APlace } from './places'

/** Lets programs of their own reach the stand-ins of a place. Gives what they need in their environment. */
export function bringsNear(): (place: Pick<APlace, 'r2' | 'supabase'>) => Promise<Record<string, string>> {
  const closing: (() => Promise<unknown>)[] = []
  afterAll(() => Promise.all(closing.map((close) => close())))
  return async ({ r2, supabase }) => {
    const server = createServer((request, response) => {
      const headers = Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name, String(value)]))
      const { 'x-far-away': url = '', method = request.method ?? 'GET' } = headers
      const ask = async () => {
        const body = new Uint8Array(await buffer(request))
        const isFile = new URL(url).hostname.endsWith('.r2.cloudflarestorage.com')
        if (isFile) return r2.phone(method, url, headers, body.length > 0 ? body : undefined)
        return supabase.send(url, { method, headers, body: body.length > 0 ? body : null })
      }
      void ask().then(async (answer) => {
        const bytes = new Uint8Array(await answer.arrayBuffer())
        response.writeHead(answer.status, Object.fromEntries(answer.headers)).end(bytes)
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    closing.push(() => {
      server.closeAllConnections()
      return new Promise((resolve) => server.close(resolve))
    })
    return {
      FAR_AWAY: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
      NODE_OPTIONS: `--require ${fileURLToPath(new URL('far-away.cjs', import.meta.url))}`,
    }
  }
}
