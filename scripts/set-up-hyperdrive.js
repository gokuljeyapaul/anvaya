import process from 'node:process'
import { ask, NAME, ourHyperdrives, say, stop } from './cloudflare.js'
import { readCertificate, readyCertificate } from './set-up-certificate.js'
import { APP_LOGIN, renewLogin } from './set-up-login.js'

/**
 * Makes or corrects the way from the Worker to the database: straight to it, or through Supabase's pooler where
 * Cloudflare can't reach it. The Worker signs in as itself there, not as the owner. Prints steps, and yes or no.
 *
 * @typedef {{ scheme: string, host: string, port: number, database: string, user: string, password: string }} Origin
 */
const PORT = 5432
/** Cloudflare's numbers for an address it couldn't get to, and for no reason it could name. */
const NOT_REACHED = new Set([2008, 2009, 2010, 2011, 2015])
const WRONG_PASSWORD = 2013

const { DATABASE_CA = '', DATABASE_URL = '', SUPABASE_URL = '' } = process.env
const { owner, project } = readOwner(DATABASE_URL, SUPABASE_URL)
const certificate = readCertificate(DATABASE_CA)

const found = await ourHyperdrives()
if (found === null)
  stop("Cloudflare didn't show its connections. Check CLOUDFLARE_ACCOUNT_ID, and CLOUDFLARE_SETUP_TOKEN.")
if (found.length > 1) stop('There is more than one Hyperdrive called anvaya. Delete all but one, and run this again.')

const mtls = { ca_certificate_id: await readyCertificate(certificate), sslmode: 'verify-full' }
const origin = await connect(found[0]?.id, originsFor(renewLogin(owner, certificate.toString())))
await readBack(origin)

/** Tries the way in, as Cloudflare does before it saves one. */
async function connect(/** @type {string | undefined} */ id, /** @type {Origin[]} */ [direct, pooler]) {
  for (const [how, origin] of /** @type {[string, Origin][]} */ ([
    ['directly', direct],
    ['through the pooler', pooler],
  ])) {
    const wanted = { name: NAME, origin, caching: { disabled: true }, mtls }
    // The password can't be read back to compare it, so one that is there is always written anew.
    const { ok, error } = await (id === undefined
      ? ask('POST', '/hyperdrive/configs', wanted)
      : ask('PUT', `/hyperdrive/configs/${id}`, wanted))
    say(`Hyperdrive reaches the database ${how}: ${ok ? 'yes' : 'no'}`)
    if (ok) return origin
    if (error === WRONG_PASSWORD) stopHalfway("The database doesn't know the app's new password yet.")
    if (!NOT_REACHED.has(error))
      stopHalfway("Cloudflare didn't save the connection, for another reason than reaching it.")
  }
  return stopHalfway('Cloudflare could not reach the database either way. Is the project running at Supabase?')
}

/** The app's password has changed by now, and Cloudflare may still have the old one. */
function stopHalfway(/** @type {string} */ why) {
  return stop(`${why}\nRun this again soon: until it works, Anvaya can't reach its database.`)
}

async function readBack(/** @type {Origin} */ { host, port, database, user }) {
  const [saved, ...others] = (await ourHyperdrives()) ?? []
  const there = saved?.origin
  const isRight = [there?.host === host, there?.port === port, there?.database === database, there?.user === user]
  if (others.length > 0 || isRight.includes(false)) stop('The connection was saved as it should be: no')
  say('The connection was saved as it should be: yes')
}

function readOwner(/** @type {string} */ databaseUrl, /** @type {string} */ supabaseUrl) {
  const project = /^https:\/\/([a-z\d]+)\.supabase\.co\/?$/.exec(supabaseUrl.trim())?.[1]
  if (project === undefined) stop("SUPABASE_URL isn't right: it must look like https://yourproject.supabase.co")
  const { host, user, password, database } = readDatabaseUrl(databaseUrl.trim())
  if (host === '' || password === '') stop("DATABASE_URL isn't right: copy the address of the pooler again.")
  if (user !== `postgres.${project}`) {
    stop("DATABASE_URL isn't right: it must be the address of the pooler, and of the project that SUPABASE_URL names.")
  }
  return { owner: { host, port: PORT, database, user, password }, project }
}

/** @returns {Origin[]} */
function originsFor(/** @type {string} */ password) {
  const both = { scheme: 'postgres', port: PORT, database: owner.database, password }
  return [
    { ...both, host: `db.${project}.supabase.co`, user: APP_LOGIN },
    { ...both, host: owner.host, user: `${APP_LOGIN}.${project}` },
  ]
}

function readDatabaseUrl(/** @type {string} */ text) {
  try {
    const { hostname, username, password, pathname } = new URL(text)
    const [user = '', secret = '', database = ''] = [username, password, pathname.slice(1)].map(decodeURIComponent)
    return { host: hostname, user, password: secret, database: database || 'postgres' }
  } catch {
    return { host: '', user: '', password: '', database: '' }
  }
}
