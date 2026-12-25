import { X509Certificate } from 'node:crypto'
import { ask, say, stop } from './cloudflare.js'

const NAME = 'anvaya-database'
const PAUSE_MS = 10_000
const TRIES = 60

/** Reads DATABASE_CA, before anything is asked or changed. Cloudflare takes one certificate, not several in one. */
export function readCertificate(/** @type {string} */ text) {
  const certificate = parse(text)
  if (text.split('-----BEGIN CERTIFICATE-----').length !== 2 || !certificate?.ca) {
    stop("DATABASE_CA isn't right: it must be the whole of the one certificate that Supabase lets you download.")
  }
  return certificate
}

function parse(/** @type {string} */ text) {
  try {
    return new X509Certificate(text)
  } catch {
    return null
  }
}

/** Makes sure that Hyperdrive can use this certificate, and gives its id. */
export async function readyCertificate(/** @type {X509Certificate} */ certificate) {
  const id = (await find(certificate)) ?? (await upload(certificate))
  for (let tried = 0; tried < TRIES; tried += 1) {
    if (tried > 0) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
    // Asking for it again is the only way to hear how far it is.
    const { ok, result } = await ask('POST', '/hyperdrive/mtls/bind', { mtls_certificate_id: id, enabled: true })
    if (!ok && tried === 0) stop("Hyperdrive may use the certificate: no, Cloudflare didn't allow it.")
    if (ok && result?.binding_status === 'active') {
      say('Hyperdrive may use the certificate: yes')
      return id
    }
  }
  return stop('Hyperdrive may use the certificate: not yet. Cloudflare is still handing it out: run this again later.')
}

/** Cloudflare writes certificates anew, so what they say is compared, not how they are written. */
async function find(/** @type {X509Certificate} */ certificate) {
  const { ok, result } = await listed()
  if (!ok) stop("Cloudflare didn't show its certificates. Check CLOUDFLARE_ACCOUNT_ID, and CLOUDFLARE_SETUP_TOKEN.")
  const same = result.find(
    ({ certificates = '' }) => parse(certificates)?.fingerprint256 === certificate.fingerprint256,
  )
  if (same) say('Cloudflare has the certificate: yes')
  return same?.id
}

const listed = () => ask('GET', '/mtls_certificates?per_page=1000')

async function upload(/** @type {X509Certificate} */ certificate) {
  const { result: all } = await listed()
  const isTaken = all?.some((/** @type {{ name?: string }} */ { name }) => name === NAME)
  // Another certificate may still be in use, so it stays, and this one gets a name that no other can have.
  const name = isTaken ? `${NAME}-${certificate.fingerprint256.replaceAll(':', '').slice(0, 12)}` : NAME
  const { ok, result } = await ask('POST', '/mtls_certificates', {
    ca: true,
    certificates: certificate.toString(),
    name,
  })
  if (!ok || !result?.id) stop("Cloudflare has the certificate: no, it didn't take it. Check DATABASE_CA.")
  say('Cloudflare has the certificate: yes, it was just handed over')
  return result.id
}
