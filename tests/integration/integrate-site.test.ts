import { mkdir, writeFile } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { HARD_DAY } from '../../scripts/integrate/made-up.js'
import { openSite } from '../../scripts/integrate/site.js'
import { temporaryFolders } from '../support/temporary'

const newFolder = temporaryFolders()
const heard: { method: string; path: string; status: number }[] = []
const SAID = {
  text: '[en-IN] உன் பல் காணாமல் போச்சு.',
  original: 'உன் பல் காணாமல் போச்சு.',
  other: '[en-IN] Hello',
  question: '[ta-IN] உன் பல் காணாமல் போச்சு. பாட்டி சிரிச்சா.',
}
let site: Awaited<ReturnType<typeof openSite>>
const backend = createServer((request, response) => {
  const { url } = request
  if (url === '/v1/heard') {
    let body = ''
    request.on('data', (some) => (body += String(some)))
    request.on('end', () => {
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ got: body, length: Number(request.headers['content-length']) }))
    })
    return
  }
  if (url === '/v1/said') response.writeHead(201, { 'content-type': 'application/json' }).end(JSON.stringify(SAID))
  else response.writeHead(200, { 'content-type': 'audio/wav' }).end(JSON.stringify(SAID))
})

beforeAll(async () => {
  const folder = join(await newFolder(), 'pages')
  await mkdir(folder)
  await writeFile(join(folder, 'index.html'), 'the app')
  await writeFile(join(folder, '../secret.html'), 'secret')
  site = await openSite((request) => void heard.push(request))
  site.show(folder)
  await new Promise<void>((done) => backend.listen(0, '127.0.0.1', done))
  site.connect((backend.address() as AddressInfo).port)
})
afterAll(() => {
  site.close()
  backend.close()
})
const get = (path: string) => fetch(site.origin + path)

it('passes on what the backend says, and tells what was asked', async () => {
  const answer = await get('/api/v1/said?a=1').then(() => get('/api/v1/said'))
  expect(answer.status).toBe(201)
  expect(heard.at(-1)).toEqual({ method: 'GET', path: '/v1/said', status: 201 })
  // The one story of the rehearsal reads like a real translation. Everything else is as the backend said it.
  expect(await answer.json()).toEqual({
    ...SAID,
    text: 'Your tooth went missing.',
    question: 'நான் சின்ன வயசுல என்ன குறும்பு பண்ணினேன்?',
  })
})

it('plants the mark that the rehearsal looks for, and nobody sees it', async () => {
  const send = async (text: string) => {
    const headers = { 'content-type': 'application/json' }
    const answer = await fetch(`${site.origin}/api/v1/heard`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text }),
    })
    return (await answer.json()) as { got: string; length: number }
  }
  const { got, length } = await send(HARD_DAY)
  expect(JSON.parse(got)).toEqual({ text: HARD_DAY })
  // The backend got more than what is shown.
  expect(length).toBeGreaterThan(got.length)
  expect(await send('Good morning')).toEqual({ got: '{"text":"Good morning"}', length: 23 })
})

it('never touches a file', async () => {
  expect(await (await get('/files/sound')).json()).toEqual(SAID)
})

it('opens the app at any address, and nothing outside its folder', async () => {
  expect(await (await get('/join')).text()).toBe('the app')
  expect((await get('/%2e%2e/secret.html')).status).toBe(404)
  expect((await get('/missing.js')).status).toBe(404)
})

it('lets a live line through to the backend, and through nothing else', async () => {
  const came: (string | undefined)[] = []
  backend.on('upgrade', ({ url, headers }, socket) => {
    came.push(url, headers.origin)
    if (url !== '/v1/me/live') socket.end('HTTP/1.1 403 Forbidden\r\n\r\n')
    else socket.write('HTTP/1.1 101 Switching Protocols\r\nconnection: Upgrade\r\nupgrade: websocket\r\n\r\n')
    socket.on('data', (some) => socket.write(`back: ${String(some)}`))
  })
  const opens = (path: string) =>
    new Promise<number | Socket>((resolve) => {
      const headers = { connection: 'Upgrade', upgrade: 'websocket', origin: site.origin }
      const { hostname, port } = new URL(site.origin)
      request({ hostname, port, path, headers })
        .on('upgrade', (_, socket: Socket) => {
          resolve(socket)
        })
        .on('response', ({ statusCode = 0 }) => {
          resolve(statusCode)
        })
        .on('error', () => {
          resolve(0)
        })
        .end()
    })
  const line = await opens('/api/v1/me/live')
  if (typeof line === 'number') throw new Error(`Refused with ${String(line)}`)
  const heard = new Promise((resolve) =>
    line.once('data', (some) => {
      resolve(String(some))
    }),
  )
  line.write('ping')
  expect(await heard).toBe('back: ping')
  line.destroy()
  expect([await opens('/api/v1/other'), await opens('/v1/me/live')]).toEqual([403, 0])
  expect(came).toEqual(['/v1/me/live', site.origin, '/v1/other', site.origin])
})
