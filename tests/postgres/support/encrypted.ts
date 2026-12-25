import { createConnection, createServer } from 'node:net'
import type { AddressInfo, Socket } from 'node:net'
import { TLSSocket } from 'node:tls'
import { afterAll, beforeAll } from 'vitest'
import { makeCertificate } from '../../support/certificates'

/** Puts encryption in front of the Postgres on this machine, and passes everything on as it is. */
export function encrypted(target: () => URL): () => { url: string; certificate: string } {
  const certificate = makeCertificate('localhost')
  const sockets = new Set<Socket>()
  const server = createServer((plain) => {
    sockets.add(plain)
    plain.once('data', () => {
      plain.write('S')
      const phone = new TLSSocket(plain, { isServer: true, ...certificate })
      const { hostname, port } = target()
      const postgres = createConnection({ host: hostname.replaceAll(/[[\]]/g, ''), port: Number(port || '5432') })
      sockets.add(postgres)
      phone.pipe(postgres).pipe(phone)
      for (const [one, other] of [
        [phone, postgres],
        [postgres, phone],
      ] as const) {
        one.on('error', () => other.destroy()).on('close', () => other.destroy())
      }
    })
  })
  beforeAll(() => new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve)))
  afterAll(async () => {
    for (const socket of sockets) socket.destroy()
    await new Promise((resolve) => server.close(resolve))
  })
  return () => {
    const url = new URL(target())
    url.hostname = 'localhost'
    url.port = String((server.address() as AddressInfo).port)
    return { url: url.href, certificate: certificate.cert }
  }
}
