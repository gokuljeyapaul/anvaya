import { readFile } from 'node:fs/promises'
import { createServer, request as ask } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'

const TYPES = /** @type {Record<string, string>} */ ({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
})

/**
 * One address for the built pages and the backend, as when it is live. Every request that a screen makes is told to
 * `heard`, with status 0 when the backend didn't answer at all.
 *
 * @param {(request: { method: string, path: string, status: number }) => void} heard
 */
export async function openSite(heard) {
  let [pages, backend] = ['', 0]
  const server = createServer((request, response) => {
    const { method = 'GET', url = '/', headers } = request
    const isApi = url.startsWith('/api/')
    if (!isApi && !url.startsWith('/files')) return void page(pages, url, response)
    const path = isApi ? url.slice('/api'.length) : url
    // With the host it was asked for, because links to files are made from that.
    const passed = ask({ host: '127.0.0.1', port: backend, method, path, headers }, (answer) => {
      const status = answer.statusCode ?? 0
      heard({ method, path, status })
      response.writeHead(status, answer.headers)
      answer.pipe(response)
    })
    passed.on('error', () => {
      heard({ method, path, status: 0 })
      if (!response.headersSent) response.writeHead(502)
      response.end()
    })
    request.pipe(passed)
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', () => done(undefined)))
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address())
  return {
    origin: `http://localhost:${port}`,
    /** @param {number} at */
    connect: (at) => void (backend = at),
    /** @param {string} folder what Vite built */
    show: (folder) => void (pages = resolve(folder)),
    close() {
      server.closeAllConnections()
      server.close()
    },
  }
}

/** Any address that isn't a file opens the app, which then looks at the address itself. */
async function page(/** @type {string} */ folder, /** @type {string} */ url, /** @type {any} */ response) {
  const file = resolve(join(folder, new URL(url, 'http://localhost').pathname))
  const isInside = file.startsWith(folder + sep)
  const found = isInside && extname(file) !== '' ? await readFile(file).catch(() => null) : null
  if (!found && extname(file) !== '') return response.writeHead(404).end()
  const type = found ? (TYPES[extname(file)] ?? 'application/octet-stream') : TYPES['.html']
  response.writeHead(200, { 'content-type': type }).end(found ?? (await readFile(join(folder, 'index.html'))))
}
