import process from 'node:process'
import { NAME, ask, say, stop } from './cloudflare.js'

/**
 * Gives the teaser the address of the app, but only while nobody has it. Wrangler, without a terminal, takes a custom
 * domain from any other Worker without asking. That is how the app gets it from the teaser, and it must never go back.
 *
 *   node scripts/give-teaser-its-address.js <the address>
 */
const TEASER = `${NAME}-teaser`
const { hostname } = new URL(process.argv[2] ?? '')

/** The Worker at our address, null for none, or undefined when Cloudflare doesn't say. */
async function whoHasIt() {
  const { ok, result } = await ask('GET', `/workers/domains?hostname=${hostname}`)
  if (!ok || !Array.isArray(result)) return undefined
  return result.find((one) => one.hostname === hostname)?.service ?? null
}

const holder = await whoHasIt()
if (holder === undefined) stop('Cloudflare didn’t say who has the address, so nothing was changed.')
if (holder === NAME) stop('Anvaya itself is at the address now. It stays there. Switch TEASER off.')
if (holder !== null && holder !== TEASER) stop('Something else is at the address, so TEASER can’t have it.')

if (holder === null) {
  // As wrangler asks for it, but without taking it from anybody who got it since we looked.
  const { ok } = await ask('PUT', `/workers/scripts/${TEASER}/domains/records`, {
    override_scope: true,
    override_existing_origin: false,
    override_existing_dns_record: false,
    origins: [{ hostname }],
  })
  if (!ok) stop('Cloudflare refused the address. Is there a DNS record with that name, or did Anvaya just get it?')
  if ((await whoHasIt()) !== TEASER) stop('Cloudflare didn’t give the teaser the address.')
}
say('The teaser has the address: yes')
