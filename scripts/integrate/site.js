import { Buffer } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import { createServer, request as ask } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { HARD_DAY, PLANTED, REHEARSED } from './made-up.js'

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
      if (!String(answer.headers['content-type']).startsWith('application/json')) {
        response.writeHead(status, answer.headers)
        answer.pipe(response)
        return
      }
      void textOf(answer).then((text) => {
        const body = Buffer.from(translated(text))
        // It is sent in one piece now, whichever way it came.
        const headers = { ...answer.headers, 'content-length': body.length }
        delete headers['transfer-encoding']
        response.writeHead(status, headers).end(body)
      })
    })
    passed.on('error', () => {
      heard({ method, path, status: 0 })
      if (!response.headersSent) response.writeHead(502)
      response.end()
    })
    if (!String(headers['content-type']).startsWith('application/json')) return void request.pipe(passed)
    void textOf(request).then((text) => {
      const body = Buffer.from(text.replaceAll(HARD_DAY, HARD_DAY + PLANTED))
      passed.removeHeader('transfer-encoding')
      passed.setHeader('content-length', body.length)
      passed.end(body)
    })
  })
  /** The live line is a WebSocket, which only has to be let through. @type {Set<import('node:stream').Duplex>} */
  const lines = new Set()
  server.on('upgrade', ({ method, url = '', headers }, socket, head) => {
    const forget = () => void lines.delete(socket)
    lines.add(socket.on('close', forget).on('error', forget))
    if (!url.startsWith('/api/')) return void socket.destroy()
    const passed = ask({ host: '127.0.0.1', port: backend, method, path: url.slice('/api'.length), headers })
    passed.on('upgrade', (answer, other, first) => {
      other.on('error', () => socket.destroy()).on('close', () => socket.destroy())
      socket.on('close', () => other.destroy())
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${linesOf(answer.rawHeaders)}\r\n`)
      socket.write(first)
      other.write(head)
      other.pipe(socket).pipe(other)
    })
    // Refused, and then the screen asks often instead.
    passed.on('response', ({ statusCode }) => socket.end(`HTTP/1.1 ${statusCode} Refused\r\nconnection: close\r\n\r\n`))
    passed.on('error', () => socket.destroy())
    passed.end()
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
      for (const line of lines) line.destroy()
      server.closeAllConnections()
      server.close()
    },
  }
}

/** As they came: a name, then what it says. @param {string[]} raw */
const linesOf = (raw) => raw.map((part, i) => (i % 2 === 0 ? `${part}: ` : `${part}\r\n`)).join('')

/** Everything that comes, in one piece. @param {import('node:http').IncomingMessage} from */
async function textOf(from) {
  const parts = []
  for await (const part of from) parts.push(part)
  return Buffer.concat(parts).toString()
}

/** Reads like a real translation, for whoever watches. Everything else stays as it is. @param {string} body */
const translated = (body) =>
  Object.entries(REHEARSED).reduce(
    (text, [rehearsed, real]) => text.replaceAll(rehearsed, real),
    body.replaceAll(PLANTED, ''),
  )

/** Any address that isn't a file opens the app, which then looks at the address itself. */
async function page(/** @type {string} */ folder, /** @type {string} */ url, /** @type {any} */ response) {
  const file = resolve(join(folder, new URL(url, 'http://localhost').pathname))
  const isInside = file.startsWith(folder + sep)
  const found = isInside && extname(file) !== '' ? await readFile(file).catch(() => null) : null
  if (!found && extname(file) !== '') return response.writeHead(404).end()
  const type = found ? (TYPES[extname(file)] ?? 'application/octet-stream') : TYPES['.html']
  response.writeHead(200, { 'content-type': type }).end(found ?? (await readFile(join(folder, 'index.html'))))
}
