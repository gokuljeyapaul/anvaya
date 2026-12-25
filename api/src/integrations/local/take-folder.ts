import { mkdir, rm } from 'node:fs/promises'
import { connect, createServer } from 'node:net'
import { join, relative } from 'node:path'

export class FolderInUse extends Error {
  constructor(folder: string) {
    super(`Another server is already using ${folder}. Stop it first.`)
  }
}

/**
 * Keeps a second server out of a folder. Gives back how to let go of it.
 * It listens on a socket inside the folder. After a crash nobody answers there, so the next server may have it.
 */
export async function takeFolder(folder: string): Promise<() => Promise<void>> {
  await mkdir(folder, { recursive: true, mode: 0o700 })
  const socket = join(folder, 'in-use')
  // The system allows a socket's address only about 100 letters.
  const nearby = relative(process.cwd(), socket)
  const address = nearby.length < socket.length ? nearby : socket
  if (await somebodyAnswers(address)) throw new FolderInUse(folder)
  await rm(socket, { force: true })

  const server = createServer((visitor) => visitor.destroy())
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject).listen(address, resolve)
  })
  return () =>
    new Promise((resolve) => {
      server.close(() => {
        resolve()
      })
    })
}

function somebodyAnswers(address: string): Promise<boolean> {
  return new Promise((resolve) => {
    const visitor = connect(address)
    visitor.once('connect', () => {
      visitor.destroy()
      resolve(true)
    })
    visitor.once('error', () => {
      resolve(false)
    })
  })
}
