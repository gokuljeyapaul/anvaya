import { execFileSync } from 'node:child_process'
import { createHash, X509Certificate } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:https'
import type { IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { afterAll } from 'vitest'
import cors from '../../../api/r2-cors.json'
import type { StandInR2 } from '../../support/r2'

export interface Certificate {
  key: string
  cert: string
  /** What Chrome has to be told, to take it as if Cloudflare had it. Everything else stays as strict as it is. */
  trust: string
}

/** Made anew for each run, for this machine only, and thrown away with its folder. */
export async function makeCertificate(folder: string, names: string[]): Promise<Certificate> {
  const [key, cert] = [join(folder, 'key.pem'), join(folder, 'cert.pem')]
  const about = ['-subj', '/CN=made-up', '-addext', `subjectAltName=${names.map((name) => `DNS:${name}`).join(',')}`]
  const kind = ['-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2']
  execFileSync('openssl', ['req', ...kind, '-keyout', key, '-out', cert, ...about], { stdio: 'ignore' })
  const made = await readFile(cert, 'utf8')
  const spki = new X509Certificate(made).publicKey.export({ type: 'spki', format: 'der' })
  return { key: await readFile(key, 'utf8'), cert: made, trust: createHash('sha256').update(spki).digest('base64') }
}

/** Storage at its own address, which lets our website send files there only as api/r2-cors.json allows. Gives its port. */
export async function showStorage(r2: StandInR2, { key, cert }: Certificate): Promise<number> {
  const server = createServer({ key, cert }, (request, response) => {
    void answers(r2, request).then(async (answer) => {
      response.writeHead(answer.status, [...answer.headers].flat())
      response.end(new Uint8Array(await answer.arrayBuffer()))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  afterAll(() => {
    server.closeAllConnections()
    server.close()
  })
  return (server.address() as AddressInfo).port
}

/** What the browser may be told about files of ours, or null when they are none of that page's business. */
function allows({ method = 'GET', headers }: IncomingMessage): Record<string, string> | null {
  const { origin = '', 'access-control-request-method': wanted = method } = headers
  const rule = cors.find((one) => one.AllowedOrigins.includes(origin) && one.AllowedMethods.includes(wanted))
  return (
    (rule && {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': rule.AllowedMethods.join(),
      'access-control-allow-headers': rule.AllowedHeaders.join(),
    }) ??
    null
  )
}

async function answers(r2: StandInR2, request: IncomingMessage): Promise<Response> {
  const { method = 'GET', url = '', headers } = request
  const allowed = allows(request)
  if (method === 'OPTIONS') return new Response(null, allowed ? { status: 204, headers: allowed } : { status: 403 })
  const parts: Uint8Array[] = []
  for await (const part of request) parts.push(part as Uint8Array)
  const said = Object.entries(headers).filter(
    (one): one is [string, string] => typeof one[1] === 'string' && !['host', 'connection'].includes(one[0]),
  )
  const body = ['GET', 'HEAD'].includes(method) ? {} : { body: Buffer.concat(parts) }
  const answer = await r2.send(`https://${headers.host ?? ''}${url}`, { method, headers: said, ...body })
  const all = new Headers(answer.headers)
  for (const [name, value] of Object.entries(allowed ?? {})) all.set(name, value)
  return new Response(await answer.arrayBuffer(), { status: answer.status, headers: all })
}
