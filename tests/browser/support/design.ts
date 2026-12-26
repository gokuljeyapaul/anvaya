import { rm } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { createServer as createSocket } from 'node:net'
import { join } from 'node:path'
import { afterAll } from 'vitest'
import { createServer } from 'vite'

const ROOT = join(import.meta.dirname, '../../..')

/** An address that nobody uses, so that the API can be told before the website is there. */
export async function freePort(): Promise<number> {
  const socket = createSocket()
  await new Promise<void>((resolve) => socket.listen(0, '127.0.0.1', resolve))
  const { port } = socket.address() as AddressInfo
  await new Promise((resolve) => socket.close(resolve))
  return port
}

/** Serves one design, `web` or `web-grey`, with the API behind it. Closed after the tests. */
export async function startDesign(folder: string, port: number, api: string): Promise<void> {
  const root = join(ROOT, folder)
  // Next to nothing else, so designs that run at the same time don't take each other's files.
  const cacheDir = join(ROOT, 'node_modules', `.vite-${folder}-${String(port)}`)
  const site = await createServer({
    root,
    configFile: join(root, 'vite.config.ts'),
    logLevel: 'error',
    cacheDir,
    server: {
      ...{ port, strictPort: true, hmr: false, watch: null },
      proxy: { '/api': { target: api, rewrite: (path) => path.replace(/^\/api/, '') }, '/files': api },
    },
  })
  afterAll(async () => {
    await site.close()
    await rm(cacheDir, { recursive: true, force: true })
  })
  await site.listen()
}
