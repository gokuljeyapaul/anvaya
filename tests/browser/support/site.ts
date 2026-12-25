import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll } from 'vitest'

export interface Site {
  /** Where the page is. The API is behind it at /api, as when it is live. */
  origin: string
  /** Says where the API is, once that has started. */
  connect: (api: string) => void
}

/** One address for the test page and the API. */
export async function startSite(): Promise<Site> {
  const page = await readFile(new URL('page.html', import.meta.url))
  let api = ''
  const server = createServer((request, response) => {
    if (!request.url?.startsWith('/api/')) {
      response.writeHead(200, { 'content-type': 'text/html' }).end(page)
      return
    }
    void passOn(api, request)
      .then(async (answer) => {
        const cookie = answer.headers.get('set-cookie')
        const headers = { 'content-type': 'application/json', ...(cookie === null ? {} : { 'set-cookie': cookie }) }
        response.writeHead(answer.status, headers).end(await answer.text())
      })
      .catch(() => {
        response.writeHead(502).end('{}')
      })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  afterAll(() => {
    server.closeAllConnections()
    server.close()
  })
  const { port } = server.address() as AddressInfo
  return { origin: `http://localhost:${String(port)}`, connect: (url) => void (api = url) }
}

async function passOn(api: string, request: IncomingMessage): Promise<Response> {
  const parts: Uint8Array[] = []
  for await (const part of request) parts.push(part as Uint8Array)
  const { method = 'GET', url = '', headers } = request
  const said = ['origin', 'cookie', 'content-type'].flatMap((name) => {
    const value = headers[name]
    return typeof value === 'string' ? [[name, value] as [string, string]] : []
  })
  const body = method === 'GET' ? {} : { body: Buffer.concat(parts) }
  return fetch(api + url.replace(/^\/api/, ''), { method, headers: said, ...body })
}
