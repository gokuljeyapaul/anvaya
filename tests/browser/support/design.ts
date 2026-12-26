import type { AddressInfo } from 'node:net'
import { createServer as createSocket } from 'node:net'
import { join } from 'node:path'
import { afterAll } from 'vitest'
import { build, preview } from 'vite'
import { temporaryFolders } from '../../support/temporary'

const ROOT = join(import.meta.dirname, '../../..')
const newFolder = temporaryFolders()

/** An address that nobody uses, so that the API can be told before the website is there. */
export async function freePort(): Promise<number> {
  const socket = createSocket()
  await new Promise<void>((resolve) => socket.listen(0, '127.0.0.1', resolve))
  const { port } = socket.address() as AddressInfo
  await new Promise((resolve) => socket.close(resolve))
  return port
}

/**
 * Builds one design, `web` or `web-grey`, and serves it with the API behind it. Closed after the tests. Vite's own server
 * for writing code asks for every file by itself, at each address anew. With several tests at the same time that took
 * longer than anybody waits for a page, and tests failed that had nothing wrong.
 */
export async function startDesign(folder: string, port: number, api: string): Promise<void> {
  const root = join(ROOT, folder)
  const outDir = await newFolder()
  const all = { root, configFile: join(root, 'vite.config.ts'), logLevel: 'error' as const }
  await build({ ...all, build: { outDir, emptyOutDir: true, minify: false, reportCompressedSize: false } })
  const site = await preview({
    ...all,
    build: { outDir },
    preview: {
      ...{ port, strictPort: true },
      proxy: { '/api': { target: api, rewrite: (path) => path.replace(/^\/api/, '') }, '/files': api },
    },
  })
  afterAll(() => site.close())
}
